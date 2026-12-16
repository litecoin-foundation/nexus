import {useCallback, useEffect, useMemo, useState} from 'react';
import {useFocusEffect, useIsFocused} from '@react-navigation/native';
import {useAppSelector} from '../../store/hooks';
import {
  isHwWalletSelectedSelector,
  selectedAccountNamesSelector,
} from '../../reducers/wallets';
import {
  getCoinPrices,
  getInfo,
  getSwapFundingOutputs,
  isCompiled,
  isRunning,
  parseAmount,
  swapBalances,
  validateAddress,
} from '../../services/basicswap';
import {independentReference} from '../../services/basicswap/rates';
import type {MbsxCoinPrices, MbsxInfo} from '../../services/basicswap/types';
import {raisedFeeNote} from '../../utils/basicswap/format';
import {HOST_COIN, PAY_IN_COINS} from '../../services/basicswap/coins';
import {coinString, RATE_TOLERANCE, slippageFor} from './useSwapAmounts';

export type SwapOrder = {
  sendCoin: string;
  receiveCoin: string;
  amountFrom: string;
  amountTo: string;
  receiveAddress: string;
  refundAddress: string;
};

export const CHAIN_FEE_RESERVE = 10000n;

type SwapFunding = ReturnType<typeof getSwapFundingOutputs>;

const positiveAmount = (coin: string, amount: string): bigint | null => {
  if (!coin || !amount) {
    return null;
  }
  try {
    const units = parseAmount(coin, amount);
    return units > 0n ? units : null;
  } catch {
    return null;
  }
};

// getSwapFundingOutputs lists the lock output first, then one output per fee
export const swapFeeSats = (
  outputs: {value: number | bigint}[] | undefined,
): bigint =>
  (outputs ?? [])
    .slice(1)
    .reduce((sum, output) => sum + BigInt(output.value), 0n);
const feeCapNote = (funding: SwapFunding) => {
  if (
    funding.error ||
    funding.total_fee_bps === undefined ||
    funding.max_fee_bps === undefined
  ) {
    return '';
  }
  const totalFee = Number(funding.total_fee_bps);
  const maxFee = Number(funding.max_fee_bps);
  return totalFee > maxFee
    ? `The swap server charges ${totalFee / 100}%, above your limit of ${maxFee / 100}%`
    : '';
};
const receiveMinimumNote = (
  funding: SwapFunding,
  receiveUnits: bigint | null,
  receiveCoin: string,
) => {
  if (receiveUnits === null || funding.min_amount_receive === undefined) {
    return '';
  }
  const minimum = positiveAmount(receiveCoin, funding.min_amount_receive);
  return minimum !== null && receiveUnits < minimum
    ? `Too small for the swap server's fees: receive at least ${funding.min_amount_receive} ${receiveCoin}`
    : '';
};

// Only the focused step polls. Review refreshes prices and funding while
// keeping the exact coin amounts and destinations chosen on the form.
export const useSwapMarket = (sendCoin: string, receiveCoin: string) => {
  const connected = useAppSelector(state => state.mbsx.connected);
  const running = useAppSelector(state => state.mbsx.running);
  const walletBalance = useAppSelector(state => state.balance);
  const isHwWallet = useAppSelector(isHwWalletSelectedSelector);
  const {ltcAccount} = useAppSelector(selectedAccountNamesSelector);
  const [prices, setPrices] = useState<MbsxCoinPrices | null>(null);
  const [info, setInfo] = useState<MbsxInfo | null>(null);
  const slippage = slippageFor(info?.max_margin_bps);
  const slippageLabel = `${+(slippage * 100).toFixed(2)}%`;
  const [balances, setBalances] = useState<{
    spendable: bigint;
    unconfirmed: bigint;
  } | null>(null);
  // `running` goes true when initialise() returns, before the handshake that
  // carries the prices.
  useFocusEffect(
    useCallback(() => {
      const read = () => {
        setPrices(getCoinPrices());
        setInfo(getInfo());
      };
      read();
      const timer = setInterval(read, 2000);
      return () => clearInterval(timer);
    }, []),
  );
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    let live = true;
    swapBalances(ltcAccount)
      .then(rv => live && setBalances(rv))
      .catch(() => live && setBalances(null));
    return () => {
      live = false;
    };
  }, [focused, ltcAccount, running, walletBalance]);
  // getInfo reports the coins the module loaded, so one disabled in settings is
  // absent here.
  const offeredCoins = useMemo(
    () =>
      PAY_IN_COINS.filter(coin =>
        info ? !!info.coins[coin] : isCompiled(coin),
      ),
    [info],
  );
  const rates = useAppSelector(state => state.mbsx.rates ?? {});
  const pricesFor = (send: string, receive: string) => {
    const independent = independentReference(
      rates,
      send,
      receive,
      Date.now() / 1000,
    );
    const glue = (coin: string) => Number(prices?.prices?.[coin] ?? 0);
    return {
      reference: independent,
      from: independent ? independent.send : glue(send),
      to: independent ? independent.receive : glue(receive),
    };
  };
  const {
    reference,
    from: priceFrom,
    to: priceTo,
  } = pricesFor(sendCoin, receiveCoin);
  const glueFrom = Number(prices?.prices?.[sendCoin] ?? 0);
  const glueTo = Number(prices?.prices?.[receiveCoin] ?? 0);
  const referenceName = reference
    ? `the ${reference.label}`
    : "the server's rate";
  const currency = reference ? 'USD' : (prices?.currency ?? 'USD');
  const serverDeviation =
    reference && glueFrom > 0 && glueTo > 0
      ? glueFrom / glueTo / (reference.send / reference.receive) - 1
      : null;
  const marketLabel = reference?.label ?? "Server's rate, not checked";
  const serverWarning =
    serverDeviation !== null && Math.abs(serverDeviation) > RATE_TOLERANCE
      ? `The server's prices differ from ${referenceName} by ${Math.round(Math.abs(serverDeviation) * 100)}%.`
      : '';
  return {
    running,
    connected,
    info,
    offeredCoins,
    balances,
    isHwWallet,
    ltcAccount,
    priceFrom,
    priceTo,
    pricesFor,
    prices,
    currency,
    marketLabel,
    referenceName,
    serverWarning,
    slippage,
    slippageLabel,
  };
};

export const useSwapQuote = (
  order: SwapOrder,
  market: ReturnType<typeof useSwapMarket>,
) => {
  const {
    sendCoin,
    receiveCoin,
    amountFrom,
    amountTo,
    receiveAddress,
    refundAddress,
  } = order;
  const {running, connected, info, offeredCoins, balances, isHwWallet} = market;
  const payIn = sendCoin !== HOST_COIN;
  const needsReceiver = receiveCoin !== HOST_COIN;
  const refundInvalid =
    payIn &&
    !!sendCoin &&
    !!refundAddress &&
    !validateAddress(sendCoin, refundAddress);
  const receiverInvalid =
    needsReceiver &&
    !!receiveCoin &&
    !!receiveAddress &&
    !validateAddress(receiveCoin, receiveAddress);
  // The handshake says which coins the server bridges; no request before it
  const bridgeProblem = (snapshot: MbsxInfo) => {
    const unbridgedCoin = [sendCoin, receiveCoin].find(
      coin => coin !== '' && snapshot.coins[coin]?.bridge_supported !== true,
    );
    if (unbridgedCoin) {
      return `The swap server has no bridge for ${unbridgedCoin}`;
    }
    if (payIn && snapshot.coins[sendCoin]?.deposit_scan) {
      return `Wait for the ${sendCoin} pay-in scan to finish`;
    }
    return '';
  };

  const sendUnits = running ? positiveAmount(sendCoin, amountFrom) : null;
  const receiveUnits = running ? positiveAmount(receiveCoin, amountTo) : null;

  const funding = useMemo(
    () =>
      running && info && sendUnits !== null && receiveCoin
        ? getSwapFundingOutputs(sendCoin, receiveCoin, amountFrom)
        : null,
    [running, info, sendUnits, receiveCoin, sendCoin, amountFrom],
  );
  const quote = useMemo(() => {
    if (
      !funding ||
      funding.error ||
      funding.total_fee_bps === undefined ||
      funding.max_fee_bps === undefined
    ) {
      return null;
    }
    return {
      feeBps: Number(funding.fee_bps ?? funding.total_fee_bps),
      feeSats: swapFeeSats(funding.outputs),
      unit: positiveAmount(sendCoin, '1') ?? 0n,
      raisedFrom:
        funding.fees_raised && funding.nominal_fee_bps !== undefined
          ? funding.nominal_fee_bps
          : null,
    };
  }, [funding, sendCoin]);
  const receiveFeeBps = Number(funding?.receive_fee_bps ?? 0);
  const fundingProblem = (current: SwapFunding) => {
    if (current.min_amount !== undefined) {
      return current.error || `Send at least ${current.min_amount} ${sendCoin}`;
    }
    // Monero's funding preview cannot build a placeholder lock address. Its
    // pay-in uses a deposit address instead.
    const lockAddressUnavailable =
      payIn && current.error === 'Could not encode a lock address';
    if (current.error && !lockAddressUnavailable) {
      return current.error;
    }
    if (!payIn && !current.outputs) {
      return 'Could not size the swap';
    }
    return (
      feeCapNote(current) ||
      receiveMinimumNote(current, receiveUnits, receiveCoin)
    );
  };
  const spendLimit = (current: SwapFunding) => {
    if (
      !payIn &&
      balances &&
      sendUnits !== null &&
      sendUnits + swapFeeSats(current.outputs) + CHAIN_FEE_RESERVE >
        balances.spendable
    ) {
      return 'That is more than you can spend. The network fee and the swap fee come out of this Litecoin.';
    }
    return '';
  };

  const blockNote =
    (info ? bridgeProblem(info) : '') ||
    (funding ? fundingProblem(funding) : '');
  const spendNote = funding ? spendLimit(funding) : '';
  const canGetOffers =
    running &&
    connected &&
    info?.connected === true &&
    sendCoin !== receiveCoin &&
    (!payIn ||
      (offeredCoins.includes(sendCoin) && !!refundAddress && !refundInvalid)) &&
    (!needsReceiver ||
      (offeredCoins.includes(receiveCoin) &&
        !!receiveAddress &&
        !receiverInvalid)) &&
    sendUnits !== null &&
    receiveUnits !== null &&
    (payIn || (!isHwWallet && balances !== null)) &&
    funding !== null &&
    blockNote === '' &&
    spendNote === '';

  // The bridge and fee schedule may change while the user reviews the request.
  const recheckFunding = () => {
    if (!isRunning()) {
      throw new Error('Swaps are not running');
    }
    const snapshot = getInfo();
    if (!snapshot?.connected) {
      throw new Error('Not connected to the swap server');
    }
    const bridge = bridgeProblem(snapshot);
    if (bridge) {
      throw new Error(bridge);
    }
    const current = getSwapFundingOutputs(sendCoin, receiveCoin, amountFrom);
    const problem = fundingProblem(current) || spendLimit(current);
    if (problem) {
      throw new Error(problem);
    }
    return current;
  };

  const quoteBps = quote ? quote.feeBps + receiveFeeBps : 0;
  const receiveFee =
    receiveFeeBps > 0 && receiveFeeBps < 10000
      ? coinString((Number(amountTo) * receiveFeeBps) / (10000 - receiveFeeBps))
      : '';
  const feeParts = [
    quote && quote.feeSats > 0n && quote.unit > 0n
      ? `${coinString(Number(quote.feeSats) / Number(quote.unit))} ${sendCoin}`
      : '',
    receiveFee ? `${receiveFee} ${receiveCoin}` : '',
  ].filter(Boolean);
  const raisedNote =
    quoteBps > 0 && quote?.raisedFrom != null
      ? raisedFeeNote(quote.raisedFrom)
      : '';
  return {
    canGetOffers,
    recheckFunding,
    blockNote,
    spendNote,
    sendUnits,
    receiveUnits,
    refundInvalid,
    receiverInvalid,
    quote,
    receiveFeeBps: funding && !funding.error ? receiveFeeBps : null,
    raisedNote,
    feeParts,
    quoteBps,
  };
};
