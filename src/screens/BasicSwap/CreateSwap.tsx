import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Image,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {useKeyboardHeight} from '../../components/BasicSwap/useKeyboardHeight';
import Clipboard from '@react-native-clipboard/clipboard';
import {AddressType, newAddress} from 'react-native-nitro-lndltc';
import {StackScreenProps} from '@react-navigation/stack';
import {useFocusEffect} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import Glass from '../../components/Wrappers/Glass';
import GlassSwitch from '../../components/Buttons/GlassSwitch';
import BlueButtonV2, {
  BUTTON_HEIGHT_RATIO,
} from '../../components/ButtonsV2/BlueButtonV2';
import WhiteButtonV2 from '../../components/ButtonsV2/WhiteButtonV2';
import {ScreenSizeContext} from '../../context/screenSize';
import SwapTextInput from '../../components/BasicSwap/SwapTextInput';
import {triggerLightFeedback} from '../../utils/haptic';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {
  isHwWalletSelectedSelector,
  selectedAccountNamesSelector,
} from '../../reducers/wallets';
import {setLastCoin} from '../../reducers/basicswapAddresses';
import {useSavedAddresses} from '../../components/BasicSwap/useSavedAddresses';
import {useSwapAuthorization} from '../../components/BasicSwap/useSwapAuthorization';
import {stringifyRpc} from '../../utils/basicswap/json';
import {COINS} from '../../components/BasicSwap/CoinSelector';
import {COIN_ICONS, coinPlate} from '../../theme/basicswap/swapCards';
import {
  PAY_IN_COINS,
  createDeposit,
  getCoinPrices,
  getInfo,
  getSwapFundingOutputs,
  isCompiled,
  isRunning,
  parseAmount,
  readConfig,
  confirmedSpend,
  fundingFeeRate,
  recordLeases,
  recordSigning,
  removeRequest,
  releasePrevouts,
  requestSwap,
  selectAndLeasePrevouts,
  serialisePrevout,
  swapBalances,
  validateAddress,
  rememberAddress,
  type SavedAddress,
} from '../../services/basicswap';
import {withDeadline} from '../../services/basicswap/deadline';
import {notifySwapProblem} from '../../services/basicswap/notify';
import {independentReference} from '../../services/basicswap/rates';
import {colors, getMbsxStyles} from '../../theme/basicswap';
import {IOS_SWAP_MONITORING_NOTICE} from '../../utils/basicswap/walletText';
import type {BasicSwapStackParamList} from '../../navigation/types';
import type {MbsxCoinPrices, MbsxInfo} from '../../services/basicswap/types';
import {
  RATE_TOLERANCE,
  coinString,
  slippageFor,
  useSwapAmounts,
  type AmountSide,
  type AmountUnit,
} from '../../components/BasicSwap/useSwapAmounts';
import {
  NO_OFFERS_WARNING,
  offersAvailable,
  offersEstimateText,
  providersText,
  useOffersEstimate,
} from '../../components/BasicSwap/useOffersEstimate';
import {
  plainAddress,
  raisedFeeNote,
  shortAddress,
  shortId,
  typedAmount,
} from '../../utils/basicswap/format';

type Props = StackScreenProps<BasicSwapStackParamList, 'CreateSwap'>;

// The coin lnd holds: a swap sends it from there, a pay-in receives it there.
const HOST_COIN = 'LTC';

const CHAIN_FEE_RESERVE = 10000n;

// getSwapFundingOutputs lists the lock output first, then one output per fee
const swapFeeSats = (outputs: {value: number | bigint}[] | undefined): bigint =>
  (outputs ?? [])
    .slice(1)
    .reduce((sum, output) => sum + BigInt(output.value), 0n);
const feeCapNote = (funding: ReturnType<typeof getSwapFundingOutputs>) => {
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
  funding: ReturnType<typeof getSwapFundingOutputs>,
  amountTo: string,
  receiveCoin: string,
) => {
  if (funding.error || funding.min_amount_receive === undefined) {
    return '';
  }
  try {
    return parseAmount(receiveCoin, amountTo) <
      parseAmount(receiveCoin, funding.min_amount_receive)
      ? `Too small for the swap server's fees: receive at least ${funding.min_amount_receive} ${receiveCoin}`
      : '';
  } catch {
    return '';
  }
};
const fiatFieldWidth = (value: string) =>
  Math.max(18, (value || '0').length * 10);

// 36 fits eight characters beside the coin pill on a 320dp screen
const amountFontSize = (value: string) =>
  Math.max(18, Math.min(36, Math.floor(288 / Math.max(value.length, 1))));

const CoinMark = ({ticker}: {ticker?: string}) => (
  <View
    style={[
      look.coinCircle,
      {
        backgroundColor: coinPlate(ticker),
        borderWidth: ticker ? 0 : 1,
        borderColor: '#D5DBE4',
      },
    ]}>
    {ticker && COIN_ICONS[ticker] ? (
      <Image source={COIN_ICONS[ticker]} style={look.coinLogo} />
    ) : null}
  </View>
);

const CreateSwap: React.FC<Props> = ({navigation, route}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const styles = getMbsxStyles(SCREEN_HEIGHT);

  const lastCoin = useAppSelector(state => state.mbsxAddresses.lastCoin);
  const connected = useAppSelector(state => state.mbsx.connected);
  const running = useAppSelector(state => state.mbsx.running);
  const torEnabled = useAppSelector(state => state.settings.torEnabled);
  const [torApplied, setTorApplied] = useState<boolean | null>(null);
  const [coinTo, setCoinTo] = useState(lastCoin);
  const [payIn, setPayIn] = useState(false);
  const [buyCoin, setBuyCoin] = useState(HOST_COIN);
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyAddress, setBuyAddress] = useState('');
  const [addressTo, setAddressTo] = useState('');
  const [requestId, setRequestId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [prices, setPrices] = useState<MbsxCoinPrices | null>(null);
  const [info, setInfo] = useState<MbsxInfo | null>(null);
  const slippage = slippageFor(info?.max_margin_bps);
  const slippageLabel = `${+(slippage * 100).toFixed(2)}%`;
  const [receiveFeeBps, setReceiveFeeBps] = useState(0);
  const [balances, setBalances] = useState<{
    spendable: bigint;
    unconfirmed: bigint;
  } | null>(null);
  const [balanceReads, setBalanceReads] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const [coinOpen, setCoinOpen] = useState(false);
  const [receiversOpen, setReceiversOpen] = useState(false);
  const [buyReceiversOpen, setBuyReceiversOpen] = useState(false);
  const keyboardHeight = useKeyboardHeight();
  const scrollRef = useRef<ScrollView>(null);
  const amountY = useRef({from: 0, to: 0});
  const showAmount = (which: 'from' | 'to') => {
    setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: Math.max(0, amountY.current[which] - 8),
        animated: true,
      });
    }, 80);
  };
  const [spendNote, setSpendNote] = useState('');

  // `running` goes true when initialise() returns, before the handshake that
  // carries the prices.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const read = () => {
        setPrices(getCoinPrices());
        setInfo(getInfo());
      };
      read();
      readConfig().then(cfg => live && setTorApplied(cfg?.proxy !== undefined));
      setBalanceReads(reads => reads + 1);
      const timer = setInterval(read, 2000);
      return () => {
        live = false;
        clearInterval(timer);
      };
    }, []),
  );

  // getInfo reports the coins the module loaded, so one disabled in settings is
  // absent here.
  const loadedCoins = info ? Object.keys(info.coins) : null;
  const offeredCoins = loadedCoins
    ? COINS.filter(coin => loadedCoins.includes(coin))
    : COINS.filter(isCompiled);

  const sendCoin = payIn ? coinTo : HOST_COIN;
  const receiveCoin = payIn ? buyCoin : coinTo;
  const buysToHost = !payIn || buyCoin === HOST_COIN;
  const buyCoins = [HOST_COIN, ...offeredCoins].filter(coin => coin !== coinTo);

  // The handshake says which coins the server bridges; no request before it
  const unbridgedCoin = [sendCoin, receiveCoin].find(
    coin => coin !== '' && info?.coins[coin]?.bridge_supported !== true,
  );
  const bridgeNote = unbridgedCoin
    ? `The swap server has no bridge for ${unbridgedCoin}`
    : '';
  const torPending = torApplied !== null && torEnabled !== torApplied;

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

  const {
    amounts,
    setAmount,
    fixedRate,
    setFixedRate,
    valueDeviation,
    recalculate,
    reset: resetAmounts,
  } = useSwapAmounts(
    priceFrom > 0 ? String(priceFrom) : undefined,
    priceTo > 0 ? String(priceTo) : undefined,
    1 - (1 - slippage) * (1 - receiveFeeBps / 10000),
    currency,
  );
  const typeAmount =
    (side: AmountSide, unit: AmountUnit) => (value: string) => {
      const amount = typedAmount(value);
      if (amount !== null) {
        setAmount(side, unit, amount);
      }
    };
  const [rateAcknowledged, setRateAcknowledged] = useState(false);
  const offReference =
    valueDeviation !== null && Math.abs(valueDeviation) > RATE_TOLERANCE;
  const coinChosen = coinTo !== '';
  const addressInvalid =
    addressTo !== '' && coinChosen && !validateAddress(coinTo, addressTo);
  const buyAddressInvalid =
    !buysToHost && buyAddress !== '' && !validateAddress(buyCoin, buyAddress);
  const amountFrom = amounts.fromCoin;
  const amountTo = amounts.toCoin;

  // The cap is enforced at offer receipt; refusing here saves leasing coins
  const [feeNote, setFeeNote] = useState('');
  const [quote, setQuote] = useState<{
    feeBps: number;
    feeSats: bigint;
    unit: bigint;
    raisedFrom: bigint | null;
  } | null>(null);
  useEffect(() => {
    if (balanceReads === 0) {
      return;
    }
    let live = true;
    swapBalances()
      .then(rv => live && setBalances(rv))
      .catch(() => live && setBalances(null));
    return () => {
      live = false;
    };
  }, [balanceReads, running]);
  useEffect(() => {
    setReceiveFeeBps(0);
  }, [sendCoin, receiveCoin]);
  useEffect(() => {
    setFeeNote('');
    setSpendNote('');
    setQuote(null);
    if (
      amountFrom === '' ||
      sendCoin === '' ||
      receiveCoin === '' ||
      !running
    ) {
      return;
    }
    const funding = getSwapFundingOutputs(sendCoin, receiveCoin, amountFrom);
    if (funding.min_amount !== undefined) {
      setFeeNote(funding.error ?? '');
    }
    if (
      !funding.error &&
      funding.total_fee_bps !== undefined &&
      funding.max_fee_bps !== undefined
    ) {
      let unit: bigint;
      try {
        unit = parseAmount(sendCoin, '1');
      } catch {
        unit = 0n;
      }
      setQuote({
        feeBps: Number(funding.fee_bps ?? funding.total_fee_bps),
        feeSats: swapFeeSats(funding.outputs),
        unit,
        raisedFrom:
          funding.fees_raised && funding.nominal_fee_bps !== undefined
            ? funding.nominal_fee_bps
            : null,
      });
      setReceiveFeeBps(Number(funding.receive_fee_bps ?? 0));
      setFeeNote(
        feeCapNote(funding) ||
          receiveMinimumNote(funding, amountTo, receiveCoin),
      );
    }
    if (payIn || !balances) {
      return;
    }
    let amountSats: bigint;
    try {
      amountSats = parseAmount(HOST_COIN, amountFrom);
    } catch {
      return;
    }
    const feeSats = funding.error ? 0n : swapFeeSats(funding.outputs);
    if (amountSats + feeSats + CHAIN_FEE_RESERVE > balances.spendable) {
      setSpendNote(
        'That is more than you can spend. The network fee and the swap fee come out of this Litecoin.',
      );
    }
  }, [amountFrom, amountTo, balances, payIn, receiveCoin, running, sendCoin]);

  const blockNote = bridgeNote || feeNote;

  const dispatch = useAppDispatch();
  const [savedAddresses, reloadSaved] = useSavedAddresses(coinTo ?? '');
  const [savedBuyAddresses, reloadSavedBuy] = useSavedAddresses(buyCoin);
  // The swap is under way either way; a book that can't record it isn't a failure
  const keepAddress = (coin: string, address: string) => {
    try {
      rememberAddress(coin, address);
    } catch {}
  };

  // Scan pops back onto this screen with the result in params.
  const scanned = route.params?.scanData;
  const scanFor = useRef<'to' | 'buy'>('to');
  const addressFilledFor = useRef('');
  useEffect(() => {
    if (scanned) {
      if (scanFor.current === 'buy') {
        setBuyAddress(plainAddress(scanned));
      } else {
        setAddressTo(plainAddress(scanned));
        addressFilledFor.current = coinTo;
      }
      navigation.setParams({scanData: undefined});
    }
  }, [scanned, coinTo, navigation]);

  useEffect(() => {
    if (payIn || !coinTo || addressFilledFor.current === coinTo) {
      return;
    }
    const last = savedAddresses[0]?.address;
    if (!last) {
      return;
    }
    addressFilledFor.current = coinTo;
    setAddressTo(last);
  }, [coinTo, payIn, savedAddresses]);

  // Rehydration can land after the first render, so the initial state above is
  // not enough on its own.
  useEffect(() => {
    if (
      !coinTo &&
      lastCoin &&
      isCompiled(lastCoin) &&
      (!payIn || PAY_IN_COINS.includes(lastCoin))
    ) {
      setCoinTo(lastCoin);
    }
  }, [coinTo, lastCoin, payIn]);

  useEffect(() => {
    setRateAcknowledged(false);
  }, [amounts.fromCoin, amounts.toCoin]);

  const recalculateFor = (
    send: string,
    receive: string,
    receiveChanged: boolean,
  ) => {
    const next = pricesFor(send, receive);
    recalculate(
      next.from > 0 ? String(next.from) : undefined,
      next.to > 0 ? String(next.to) : undefined,
      receiveChanged,
      next.reference ? 'USD' : (prices?.currency ?? 'USD'),
    );
  };

  const selectCoin = (coin: string) => {
    if (coin !== coinTo) {
      setAddressTo('');
      addressFilledFor.current = '';
    }
    setCoinTo(coin);
    setCoinOpen(false);
    dispatch(setLastCoin(coin));
    const buy = payIn && coin === buyCoin ? HOST_COIN : buyCoin;
    if (payIn && coin === buyCoin) {
      setBuyCoin(HOST_COIN);
      setBuyAddress('');
    }
    if (payIn) {
      recalculateFor(coin, buy, buy !== buyCoin);
    } else {
      recalculateFor(HOST_COIN, coin, true);
    }
  };

  const selectBuyCoin = (coin: string) => {
    setBuyCoin(coin);
    setBuyOpen(false);
    setBuyAddress('');
    recalculateFor(coinTo, coin, true);
  };

  const flip = () => {
    const next = !payIn;
    setPayIn(next);
    setCoinOpen(false);
    setReceiversOpen(false);
    setBuyReceiversOpen(false);
    setBuyCoin(HOST_COIN);
    setBuyOpen(false);
    setBuyAddress('');
    setError('');
    resetAmounts();
    setAddressTo('');
    addressFilledFor.current = '';
    if (next && !PAY_IN_COINS.includes(coinTo)) {
      setCoinTo('');
    }
  };

  const isHwWallet = useAppSelector(isHwWalletSelectedSelector);
  const {ltcAccount} = useAppSelector(selectedAccountNamesSelector);
  const {authorize, prompt} = useSwapAuthorization(
    stringifyRpc([
      confirming,
      connected,
      isHwWallet,
      ltcAccount,
      sendCoin,
      receiveCoin,
      amountFrom,
      amountTo,
      payIn,
      addressTo,
      buyAddress,
      quote,
      receiveFeeBps,
      blockNote,
      offReference,
      rateAcknowledged,
    ]),
  );
  // Every check submit makes before it commits, so confirmSwap never needs to call it
  const validate = (): {message: string; feeNote?: string} | null => {
    if (!isRunning()) {
      return {message: 'Swaps are not running'};
    }
    if (!coinTo) {
      return {
        message: payIn ? 'Select a coin to pay' : 'Select a coin to receive',
      };
    }
    if (!offeredCoins.includes(coinTo)) {
      return {message: `${coinTo} is disabled`};
    }
    if (!addressTo) {
      return {
        message: payIn ? 'Missing refund address' : 'Missing receive address',
      };
    }
    if (!validateAddress(coinTo, addressTo)) {
      return {message: `Not a ${coinTo} address`};
    }
    // Amounts are entered in whole coins; the module holds the only conversion.
    try {
      parseAmount(sendCoin, amountFrom);
    } catch {
      return {message: 'Invalid amount to send'};
    }
    // Parsed only to reject it here: the module is sent the string. Leasing
    // coins and then failing on the receive amount would strand them.
    try {
      parseAmount(receiveCoin, amountTo);
    } catch {
      return {message: 'Invalid amount to receive'};
    }
    const quoted = getSwapFundingOutputs(sendCoin, receiveCoin, amountFrom);
    if (quoted.min_amount !== undefined) {
      return {message: quoted.error ?? '', feeNote: quoted.error ?? ''};
    }
    const capNote =
      feeCapNote(quoted) || receiveMinimumNote(quoted, amountTo, receiveCoin);
    if (capNote) {
      return {message: capNote, feeNote: capNote};
    }
    if (payIn && !buysToHost) {
      if (!offeredCoins.includes(buyCoin)) {
        return {message: `${buyCoin} is disabled`};
      }
      if (!buyAddress) {
        return {message: 'Missing receive address'};
      }
      if (!validateAddress(buyCoin, buyAddress)) {
        return {message: `Not a ${buyCoin} address`};
      }
    }
    return null;
  };

  const submit = async () => {
    if (!payIn && !(await authorize())) {
      return;
    }
    setConfirming(false);
    triggerLightFeedback();
    setRequestId('');
    setError('');
    setBusy(true);
    try {
      const problem = validate();
      if (problem) {
        if (problem.feeNote !== undefined) {
          setFeeNote(problem.feeNote);
        }
        throw new Error(problem.message);
      }
      if (payIn) {
        let receiveAddress = buyAddress;
        if (buysToHost) {
          const receive = await withDeadline(
            newAddress({
              type: AddressType.WITNESS_PUBKEY_HASH,
              account: ltcAccount,
            }),
            'NewAddress',
          );
          if (!receive?.address) {
            throw new Error('Could not get a receive address');
          }
          receiveAddress = receive.address;
        }
        const deposit = createDeposit({
          coin_from: coinTo,
          amount_from: amountFrom,
          coin_to: buyCoin,
          min_amount_to: amountTo,
          refund_address: addressTo,
          address_to: receiveAddress,
        });
        keepAddress(coinTo, addressTo);
        if (!buysToHost) {
          keepAddress(buyCoin, buyAddress);
        }
        reloadSaved();
        reloadSavedBuy();
        resetAmounts();
        setAddressTo('');
        setBuyAddress('');
        setRateAcknowledged(false);
        navigation.navigate('PayInDetail', {depositId: deposit.deposit_id});
        return;
      }
      // Change and, if the swap fails, the whole refund come back here rather
      // than to a module key, so it is one of ours.
      const change = await withDeadline(
        newAddress({
          type: AddressType.WITNESS_PUBKEY_HASH,
          account: ltcAccount,
        }),
        'NewAddress',
      );
      if (!change?.address) {
        throw new Error('Could not get a change address');
      }

      const funding = getSwapFundingOutputs(HOST_COIN, receiveCoin, amountFrom);
      if (funding.error || !funding.outputs) {
        throw new Error(`Could not size the swap: ${funding.error}`);
      }
      const spendSat = confirmedSpend(
        funding.outputs,
        amountFrom,
        quote && quote.feeBps > 0 ? quote.feeSats : 0n,
      );
      const feeRate = await fundingFeeRate(funding.outputs);
      const prevouts = await selectAndLeasePrevouts(
        funding.outputs,
        isHwWallet,
        ltcAccount,
      );

      let rv;
      try {
        rv = await requestSwap({
          coin_from: HOST_COIN,
          coin_to: coinTo,
          amount_from: amountFrom,
          amount_to: amountTo,
          address_to: addressTo,
          change_address: change.address,
          outputs: prevouts.map(serialisePrevout),
        });
      } catch (e) {
        // The coins are locked and nothing is tracking them yet.
        await releasePrevouts(prevouts);
        throw e;
      }
      if (rv.error) {
        await releasePrevouts(prevouts);
        throw new Error(rv.error);
      }
      try {
        recordLeases(rv.request_id, prevouts);
        await recordSigning(
          rv.request_id,
          prevouts,
          change.address,
          spendSat,
          feeRate,
        );
      } catch (e) {
        try {
          await removeRequest(rv.request_id, prevouts);
        } catch (cleanupError) {
          const message =
            `Could not finish setting up request ${shortId(rv.request_id)} (${(e as Error).message}). ` +
            `Cleanup failed (${(cleanupError as Error).message}). Your coins may still be reserved. Check Requests before trying again.`;
          setRequestId(rv.request_id);
          setError(message);
          await notifySwapProblem(message).catch(() => undefined);
          throw new Error(message);
        }
        throw e;
      }
      keepAddress(coinTo, addressTo);
      reloadSaved();
      setRequestId(rv.request_id);
      setBalanceReads(reads => reads + 1);
      // coinTo is deliberately kept: it is lastCoin.
      resetAmounts();
      setAddressTo('');
      setRateAcknowledged(false);
      navigation.navigate('RequestDetail', {requestId: rv.request_id});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const fillMax = () => {
    if (!balances) {
      return;
    }
    const probe = coinString(Number(balances.spendable) / 1e8);
    const funding =
      probe && receiveCoin
        ? getSwapFundingOutputs(HOST_COIN, receiveCoin, probe)
        : null;
    const feeSats =
      funding && !funding.error ? swapFeeSats(funding.outputs) : 0n;
    const room = balances.spendable - feeSats - CHAIN_FEE_RESERVE;
    setAmount('from', 'coin', coinString(Number(room > 0n ? room : 0n) / 1e8));
  };
  const spendableLabel =
    coinString(Number(balances?.spendable ?? 0n) / 1e8) || '0';

  const from = Number(amountFrom);
  const to = Number(amountTo);
  const detailsComplete =
    coinChosen &&
    offeredCoins.includes(coinTo) &&
    Number.isFinite(from) &&
    from > 0 &&
    Number.isFinite(to) &&
    to > 0 &&
    addressTo.trim() !== '' &&
    !addressInvalid &&
    (buysToHost ||
      (offeredCoins.includes(buyCoin) &&
        buyAddress.trim() !== '' &&
        !buyAddressInvalid));
  const showActions = detailsComplete || busy;
  const footerBottom = keyboardHeight > 0 ? 12 : Math.max(insets.bottom, 12);
  const footerHeight = useSharedValue(0);
  useEffect(() => {
    footerHeight.value = withTiming(
      showActions ? SCREEN_HEIGHT * BUTTON_HEIGHT_RATIO + 8 + footerBottom : 0,
      {duration: 200, easing: Easing.out(Easing.cubic)},
    );
  }, [showActions, SCREEN_HEIGHT, footerBottom, footerHeight]);
  const footerStyle = useAnimatedStyle(() => ({
    height: footerHeight.value,
    opacity: Math.min(
      1,
      footerHeight.value / (SCREEN_HEIGHT * BUTTON_HEIGHT_RATIO),
    ),
  }));
  const rateLine =
    coinChosen && from > 0 && to > 0
      ? `1 ${sendCoin} ≈ ${coinString(to / from)} ${receiveCoin}`
      : '';
  const marketRate =
    coinChosen && priceFrom > 0 && priceTo > 0
      ? `1 ${sendCoin} ≈ ${coinString(priceFrom / priceTo)} ${receiveCoin}`
      : '';
  const marketLabel = reference
    ? reference.label
    : marketRate
      ? "Server's rate, not checked"
      : '';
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
  const feeLine =
    quoteBps > 0
      ? `Swap fee ${quoteBps / 100}%${
          feeParts.length > 0 ? ` (${feeParts.join(' + ')})` : ''
        }`
      : '';
  const raisedNote =
    feeLine !== '' && quote?.raisedFrom != null
      ? raisedFeeNote(quote.raisedFrom)
      : '';

  useEffect(() => {
    setConfirming(false);
  }, [amountFrom, amountTo, addressTo, coinTo, payIn, buyCoin, buyAddress]);

  const estimate = useOffersEstimate(
    confirming && payIn && coinTo
      ? {
          coin_from: coinTo,
          amount_from: amountFrom,
          coin_to: buyCoin,
          min_amount_to: amountTo,
        }
      : null,
  );
  const [noOffersAcknowledged, setNoOffersAcknowledged] = useState(false);
  useEffect(() => {
    setNoOffersAcknowledged(false);
  }, [confirming]);
  const noOffers =
    payIn && estimate?.state === 'answered' && !offersAvailable(estimate);
  const providersLine = providersText(estimate);

  const confirmSwap = () => {
    setRequestId('');
    const problem = validate();
    if (problem) {
      if (problem.feeNote !== undefined) {
        setFeeNote(problem.feeNote);
      }
      setError(problem.message);
      return;
    }
    setError('');
    setConfirming(true);
  };

  const menuCoins = payIn
    ? offeredCoins.filter(coin => PAY_IN_COINS.includes(coin))
    : offeredCoins;
  const hostPill = (
    <View style={look.coinPill}>
      <CoinMark ticker={HOST_COIN} />
      <Text style={look.coinPillText}>{HOST_COIN}</Text>
    </View>
  );
  const coinPill = (
    <TouchableOpacity
      testID="mbsx-coin-pill"
      style={look.coinPill}
      onPress={() => setCoinOpen(open => !open)}>
      <CoinMark ticker={coinTo || undefined} />
      <Text style={look.coinPillText}>{coinTo || 'Coin'}</Text>
      <Image
        source={require('../../assets/images/forward.png')}
        style={look.chevron}
      />
    </TouchableOpacity>
  );
  const buyPill = (
    <TouchableOpacity
      testID="mbsx-buy-pill"
      style={look.coinPill}
      onPress={() => setBuyOpen(open => !open)}>
      <CoinMark ticker={buyCoin} />
      <Text style={look.coinPillText}>{buyCoin}</Text>
      <Image
        source={require('../../assets/images/forward.png')}
        style={look.chevron}
      />
    </TouchableOpacity>
  );
  const buyMenu = buyOpen ? (
    <View style={look.coinMenu}>
      {buyCoins.map(coin => (
        <TouchableOpacity
          key={coin}
          testID={`mbsx-buy-${coin}`}
          accessibilityState={{selected: buyCoin === coin}}
          style={look.coinOption}
          onPress={() => selectBuyCoin(coin)}>
          <CoinMark ticker={coin} />
          <Text style={look.coinPillText}>{coin}</Text>
        </TouchableOpacity>
      ))}
    </View>
  ) : null;
  const coinMenu = coinOpen ? (
    <View style={look.coinMenu}>
      {menuCoins.map(coin => (
        <TouchableOpacity
          key={coin}
          testID={`mbsx-coin-${coin}`}
          accessibilityState={{selected: coinTo === coin}}
          style={look.coinOption}
          onPress={() => selectCoin(coin)}>
          <CoinMark ticker={coin} />
          <Text style={look.coinPillText}>{coin}</Text>
        </TouchableOpacity>
      ))}
    </View>
  ) : null;
  const addressTools = ({
    coin,
    address,
    setAddress,
    saved,
    open,
    setOpen,
    enabled,
    ids,
    pickLabel,
    scanTarget,
  }: {
    coin: string;
    address: string;
    setAddress: (value: string) => void;
    saved: SavedAddress[];
    open: boolean;
    setOpen: React.Dispatch<React.SetStateAction<boolean>>;
    enabled: boolean;
    ids: string;
    pickLabel: string;
    scanTarget: 'to' | 'buy';
  }) => {
    const selectedSaved = saved.find(entry => entry.address === address);
    const noSaved = enabled && saved.length === 0;
    return (
      <>
        <View style={look.receiverRow}>
          <TouchableOpacity
            testID={`${ids}addresses`}
            disabled={!enabled}
            style={[
              look.receiverPick,
              look.receiverPickFlex,
              enabled ? null : look.iconBtnOff,
            ]}
            onPress={() =>
              noSaved
                ? navigation.navigate('CoinAddresses', {coin})
                : setOpen(wasOpen => !wasOpen)
            }>
            <Text style={look.receiverPickText} numberOfLines={1}>
              {selectedSaved?.label ||
                (address
                  ? shortAddress(address)
                  : noSaved
                    ? `Add a ${coin} Address`
                    : pickLabel)}
            </Text>
            <Image
              source={require('../../assets/images/forward.png')}
              style={look.chevron}
            />
          </TouchableOpacity>
          <TouchableOpacity
            testID={`${ids}paste`}
            disabled={!enabled}
            style={[look.iconBtn, enabled ? null : look.iconBtnOff]}
            onPress={async () => {
              const text = plainAddress(await Clipboard.getString());
              if (text) {
                setAddress(text);
              }
            }}>
            <Image
              source={require('../../assets/images/paste.png')}
              style={look.toolIcon}
            />
          </TouchableOpacity>
          <TouchableOpacity
            testID={`${ids}scan`}
            disabled={!enabled}
            style={[look.iconBtn, enabled ? null : look.iconBtnOff]}
            onPress={() => {
              scanFor.current = scanTarget;
              navigation.getParent()?.navigate('Scan', {
                returnRoute: 'NexusSwap',
                returnScreen: 'CreateSwap',
              });
            }}>
            <Image
              source={require('../../assets/images/qrcode-btn.png')}
              style={look.toolIcon}
            />
          </TouchableOpacity>
        </View>
        {open ? (
          <View testID={`${ids}saved-addresses`} style={look.coinMenu}>
            {saved.length === 0 ? (
              <Text style={look.emptyReceivers}>No saved addresses</Text>
            ) : (
              saved.map(entry => (
                <TouchableOpacity
                  key={entry.address}
                  testID={`${ids}saved-${entry.address}`}
                  style={look.coinOption}
                  onPress={() => {
                    setAddress(entry.address);
                    setOpen(false);
                  }}>
                  {entry.label ? (
                    <Text style={look.coinPillText}>{entry.label}</Text>
                  ) : null}
                  <Text style={look.receiverAddr} numberOfLines={1}>
                    {shortAddress(entry.address)}
                  </Text>
                </TouchableOpacity>
              ))
            )}
            <TouchableOpacity
              testID={`${ids}manage-addresses`}
              style={look.manage}
              onPress={() => navigation.navigate('CoinAddresses', {coin})}>
              <Text style={look.saved}>Manage Addresses</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </>
    );
  };

  const addressBlock = (
    <>
      {coinChosen ? null : (
        <Text testID="mbsx-select-coin-note" style={styles.rowMessage}>
          {payIn
            ? 'Select the coin to pay first'
            : 'Select the coin to receive first'}
        </Text>
      )}
      <SwapTextInput
        key={coinChosen ? 'address-on' : 'address-off'}
        testID="mbsx-address-to"
        style={[look.receiver, coinChosen ? null : styles.inputDisabled]}
        placeholder={payIn ? 'Refund Address' : 'Receive Address'}
        placeholderTextColor="#9AA0AE"
        value={addressTo}
        onChangeText={setAddressTo}
        onFocus={() => showAmount(payIn ? 'from' : 'to')}
        editable={coinChosen}
        autoCapitalize="none"
      />
      {addressInvalid ? (
        <Text testID="mbsx-address-error" style={styles.error}>
          Not a {coinTo} address
        </Text>
      ) : null}
      {addressTools({
        coin: coinTo,
        address: addressTo,
        setAddress: setAddressTo,
        saved: savedAddresses,
        open: receiversOpen,
        setOpen: setReceiversOpen,
        enabled: coinChosen,
        ids: 'mbsx-',
        pickLabel: payIn ? 'Select Address' : 'Select Receiver',
        scanTarget: 'to',
      })}
    </>
  );

  return (
    <View style={styles.container}>
      <ScrollView
        ref={scrollRef}
        style={look.scroller}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        contentContainerStyle={[
          styles.scroll,
          keyboardHeight > 0 ? {paddingBottom: 24} : null,
        ]}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (confirming) scrollRef.current?.scrollToEnd({animated: true});
        }}>
        <Text style={look.section}>Send</Text>
        <View
          style={look.card}
          onLayout={event => {
            amountY.current.from = event.nativeEvent.layout.y;
          }}>
          <View style={look.amountRow}>
            <SwapTextInput
              testID="mbsx-amount-from"
              style={[
                look.amount,
                {fontSize: amountFontSize(amounts.fromCoin)},
              ]}
              placeholder="0"
              placeholderTextColor="#C5C5CE"
              value={amounts.fromCoin}
              onChangeText={typeAmount('from', 'coin')}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              autoCorrect={false}
              underlineColorAndroid="transparent"
              onFocus={() => showAmount('from')}
            />
            {payIn ? coinPill : hostPill}
          </View>
          {payIn ? coinMenu : null}
          <View style={look.metaRow}>
            <View style={look.fiatLine}>
              <SwapTextInput
                testID="mbsx-usd-from"
                style={[
                  look.fiatInput,
                  {width: fiatFieldWidth(amounts.fromUsd)},
                ]}
                placeholder="0"
                placeholderTextColor="#747E87"
                value={amounts.fromUsd}
                onChangeText={typeAmount('from', 'usd')}
                keyboardType="decimal-pad"
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                onFocus={() => showAmount('from')}
              />
              <Text style={look.fiat}>{currency}</Text>
            </View>
            {payIn ? null : (
              <TouchableOpacity
                testID="mbsx-max"
                disabled={!balances}
                onPress={fillMax}>
                <Text
                  style={
                    look.max
                  }>{`Max. ${spendableLabel} ${HOST_COIN}`}</Text>
              </TouchableOpacity>
            )}
          </View>
          {!payIn && balances && balances.unconfirmed > 0n ? (
            <Text style={look.unconfirmed}>
              {`${coinString(Number(balances.unconfirmed) / 1e8)} ${HOST_COIN} unconfirmed`}
            </Text>
          ) : null}
          {payIn ? (
            <Text style={look.fromLine}>From Another Wallet</Text>
          ) : null}
          {payIn ? addressBlock : null}
          {spendNote !== '' ? (
            <Text testID="mbsx-spend-note" style={styles.error}>
              {spendNote}
            </Text>
          ) : null}
        </View>

        <View style={look.flipWrap}>
          <View style={look.flipLine} />
          <TouchableOpacity
            testID="mbsx-flip"
            accessibilityRole="button"
            accessibilityLabel="Reverse swap direction"
            onPress={flip}>
            <Glass radius={21} intensity={22} scheme="light" style={look.flip}>
              <Image
                source={require('../../assets/icons/switch-arrow.png')}
                style={look.flipIcon}
              />
            </Glass>
          </TouchableOpacity>
        </View>

        <Text style={look.section}>Receive</Text>
        <View
          style={look.card}
          onLayout={event => {
            amountY.current.to = event.nativeEvent.layout.y;
          }}>
          <View style={look.amountRow}>
            <SwapTextInput
              testID="mbsx-amount-to"
              style={[look.amount, {fontSize: amountFontSize(amounts.toCoin)}]}
              placeholder="0"
              placeholderTextColor="#C5C5CE"
              value={amounts.toCoin}
              onChangeText={typeAmount('to', 'coin')}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              autoCorrect={false}
              underlineColorAndroid="transparent"
              onFocus={() => showAmount('to')}
            />
            {payIn ? buyPill : coinPill}
          </View>
          {payIn ? buyMenu : coinMenu}
          <View style={[look.fiatLine, look.fiatLineBelow]}>
            <SwapTextInput
              testID="mbsx-usd-to"
              style={[look.fiatInput, {width: fiatFieldWidth(amounts.toUsd)}]}
              placeholder="0"
              placeholderTextColor="#747E87"
              value={amounts.toUsd}
              onChangeText={typeAmount('to', 'usd')}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              onFocus={() => showAmount('to')}
            />
            <Text style={look.fiat}>{currency}</Text>
          </View>
          {!payIn ? (
            addressBlock
          ) : buysToHost ? null : (
            <>
              <SwapTextInput
                testID="mbsx-buy-address"
                style={look.receiver}
                placeholder="Receive Address"
                placeholderTextColor="#9AA0AE"
                value={buyAddress}
                onChangeText={setBuyAddress}
                onFocus={() => showAmount('to')}
                autoCapitalize="none"
              />
              {buyAddressInvalid ? (
                <Text testID="mbsx-buy-address-error" style={styles.error}>
                  Not a {buyCoin} address
                </Text>
              ) : null}
              {addressTools({
                coin: buyCoin,
                address: buyAddress,
                setAddress: setBuyAddress,
                saved: savedBuyAddresses,
                open: buyReceiversOpen,
                setOpen: setBuyReceiversOpen,
                enabled: true,
                ids: 'mbsx-buy-',
                pickLabel: 'Select Receiver',
                scanTarget: 'buy',
              })}
            </>
          )}
        </View>

        {rateLine !== '' || feeLine !== '' || marketRate !== '' ? (
          <View testID="mbsx-quote" style={look.quote}>
            {rateLine !== '' ? (
              <View style={look.quoteRow}>
                <Text style={look.quoteLabel}>Rate</Text>
                <Text style={look.quoteValue}>{rateLine}</Text>
              </View>
            ) : null}
            {marketRate !== '' ? (
              <View
                style={[
                  look.quoteRow,
                  rateLine !== '' ? look.quoteRowLine : null,
                ]}>
                <Text style={look.quoteLabel}>{marketLabel}</Text>
                <Text testID="mbsx-reference" style={look.quoteValue}>
                  {marketRate}
                </Text>
              </View>
            ) : null}
            {feeLine !== '' ? (
              <Text
                style={[
                  look.quoteFee,
                  rateLine !== '' || marketRate !== ''
                    ? look.quoteRowLine
                    : null,
                ]}>
                {feeLine}
              </Text>
            ) : null}
            {raisedNote !== '' ? (
              <Text testID="mbsx-fee-raised" style={styles.rowMessage}>
                {raisedNote}
              </Text>
            ) : null}
          </View>
        ) : null}

        <TouchableOpacity
          style={look.advancedToggle}
          onPress={() => setAdvanced(open => !open)}>
          <Text style={look.advancedLabel}>Advanced</Text>
          <Image
            source={require('../../assets/images/forward.png')}
            style={[look.chevron, advanced ? look.chevronOpen : null]}
          />
        </TouchableOpacity>
        {advanced ? (
          <View style={look.card}>
            <View style={look.settingRow}>
              <Text style={look.settingLabel}>Fix Rate</Text>
              <GlassSwitch
                testID="mbsx-fix-rate"
                accessibilityLabel="Fixed exchange rate"
                initialValue={fixedRate}
                onPress={setFixedRate}
                scheme="light"
              />
            </View>
            {fixedRate ? (
              <View style={[look.settingRow, look.settingRowLine]}>
                <Text style={look.settingLabel}>Slippage</Text>
                <Text style={look.settingValue}>{slippageLabel}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {offReference ? (
          <TouchableOpacity
            testID="mbsx-rate-warning"
            onPress={() => setRateAcknowledged(true)}>
            <Text style={styles.error}>
              {`You would receive ${Math.abs(
                Math.round((valueDeviation as number) * 100),
              )}% ${
                (valueDeviation as number) < 0 ? 'less' : 'more'
              } than ${referenceName}.${
                rateAcknowledged ? '' : ' Tap this warning to continue anyway.'
              }`}
            </Text>
          </TouchableOpacity>
        ) : null}
        {serverDeviation !== null &&
        Math.abs(serverDeviation) > RATE_TOLERANCE ? (
          <Text testID="mbsx-server-price-note" style={styles.error}>
            {`The server's prices differ from ${referenceName} by ${Math.round(
              Math.abs(serverDeviation) * 100,
            )}%.`}
          </Text>
        ) : null}
        {torPending ? (
          <Text testID="mbsx-tor-pending" style={styles.rowMessage}>
            Tor is on in Nexus. It applies to this swap after you leave and come
            back, or after the app restarts while a swap is in flight.
          </Text>
        ) : null}
        {blockNote !== '' ? (
          <Text testID="mbsx-bridge-note" style={styles.rowMessage}>
            {blockNote}
          </Text>
        ) : null}
        {error !== '' ? (
          <Text testID="mbsx-error" style={styles.error}>
            {error}
          </Text>
        ) : null}
        {requestId !== '' ? (
          <TouchableOpacity
            testID="mbsx-request"
            onPress={() => navigation.navigate('RequestDetail', {requestId})}>
            <Text
              style={styles.link}>{`Request sent: ${shortId(requestId)}`}</Text>
          </TouchableOpacity>
        ) : null}
        {confirming ? (
          <View testID="mbsx-confirm" style={look.confirmCard}>
            <Text style={look.confirmTitle}>Confirm Request</Text>
            {Platform.OS === 'ios' ? (
              <Text style={look.confirmNote}>{IOS_SWAP_MONITORING_NOTICE}</Text>
            ) : null}
            <Text style={look.confirmLine}>
              {payIn
                ? `Pay ${amountFrom} ${sendCoin} from another wallet`
                : `Send ${amountFrom} ${sendCoin}`}
            </Text>
            <Text style={look.confirmLine}>
              {`Receive ${amountTo} ${receiveCoin}`}
            </Text>
            <Text style={look.confirmLine} numberOfLines={2}>
              {payIn ? `Refund to ${addressTo}` : `To ${addressTo}`}
            </Text>
            {buysToHost ? null : (
              <Text style={look.confirmLine} numberOfLines={2}>
                {`To ${buyAddress}`}
              </Text>
            )}
            {rateLine ? <Text style={look.confirmLine}>{rateLine}</Text> : null}
            {feeLine ? <Text style={look.confirmLine}>{feeLine}</Text> : null}
            {raisedNote ? (
              <Text style={look.confirmNote}>{raisedNote}</Text>
            ) : null}
            {payIn ? (
              <>
                <Text testID="mbsx-offers-estimate" style={look.confirmLine}>
                  {`Offers Now: ${offersEstimateText(estimate)}`}
                </Text>
                {providersLine ? (
                  <Text style={look.confirmLine}>{providersLine}</Text>
                ) : null}
                <Text style={look.confirmNote}>
                  An estimate: offers can be withdrawn before your payment
                  confirms.
                </Text>
              </>
            ) : null}
            {noOffers ? (
              <TouchableOpacity
                testID="mbsx-no-offers-warning"
                onPress={() => setNoOffersAcknowledged(true)}>
                <Text style={styles.error}>
                  {`${NO_OFFERS_WARNING}${
                    noOffersAcknowledged
                      ? ''
                      : ' Tap this warning to continue anyway.'
                  }`}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      <Animated.View
        style={[look.footer, footerStyle]}
        pointerEvents={showActions ? 'auto' : 'none'}>
        {showActions ? (
          <View style={[look.footerContent, {paddingBottom: footerBottom}]}>
            {confirming ? (
              <View style={look.confirmActions}>
                <View style={look.confirmAction}>
                  <WhiteButtonV2
                    testID="mbsx-confirm-cancel"
                    textValue="Cancel"
                    onPress={() => setConfirming(false)}
                    disabled={busy}
                  />
                </View>
                <View style={look.confirmAction}>
                  <BlueButtonV2
                    testID="mbsx-submit"
                    textValue="Get Offers"
                    loading={busy}
                    onPress={() => void submit()}
                    disabled={
                      blockNote !== '' || (noOffers && !noOffersAcknowledged)
                    }
                  />
                </View>
              </View>
            ) : (
              <BlueButtonV2
                testID="mbsx-submit"
                textValue="Get Offers"
                loading={busy}
                onPress={confirmSwap}
                disabled={
                  !connected ||
                  !coinChosen ||
                  addressInvalid ||
                  buyAddressInvalid ||
                  blockNote !== '' ||
                  (offReference && !rateAcknowledged)
                }
              />
            )}
          </View>
        ) : null}
      </Animated.View>
      {prompt}
    </View>
  );
};

const look = StyleSheet.create({
  section: {
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    fontWeight: '700',
    color: '#747E87',
    marginBottom: 8,
    marginTop: 4,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 8,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  amount: {
    flex: 1,
    minHeight: 56,
    fontSize: 36,
    lineHeight: 44,
    color: colors.text,
    // iOS insets the native text rect by this padding, including placeholders.
    padding: 0,
    textAlignVertical: 'center',
  },
  coinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 6,
  },
  coinCircle: {
    width: 32,
    height: 32,
    borderRadius: 22,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginRight: 8,
  },
  coinLogo: {
    width: 32,
    height: 32,
  },
  coinPillText: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: colors.text,
    fontSize: 14,
  },
  chevron: {
    width: 10,
    height: 10,
    marginLeft: 6,
    tintColor: '#747E87',
    transform: [{rotate: '90deg'}],
  },
  coinMenu: {
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: '#F4F7FB',
    overflow: 'hidden',
  },
  coinOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  fiatLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  fiatLineBelow: {
    marginTop: 6,
  },
  fiatInput: {
    minWidth: 12,
    color: '#747E87',
    fontSize: 14,
    padding: 0,
  },
  fiat: {
    fontFamily: 'Satoshi Variable',
    color: '#747E87',
    fontSize: 14,
    marginLeft: 4,
  },
  max: {
    fontFamily: 'Satoshi Variable',
    color: '#2C72FF',
    fontWeight: '700',
    fontSize: 14,
  },
  fromLine: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E8E8E8',
    paddingTop: 12,
    fontFamily: 'Satoshi Variable',
    color: colors.text,
    fontSize: 14,
  },
  flipWrap: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 0,
    zIndex: 2,
  },
  flipLine: {
    position: 'absolute',
    left: 28,
    right: 28,
    height: 1,
    backgroundColor: '#E4E8EE',
  },
  flip: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipIcon: {
    width: 18,
    height: 18,
    tintColor: '#8B93A7',
    transform: [{rotate: '90deg'}],
  },
  receiverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  receiverPickFlex: {
    flex: 1,
    marginTop: 0,
  },
  receiver: {
    flex: 1,
    marginTop: 16,
    borderRadius: 22,
    backgroundColor: '#F4F7FB',
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: colors.text,
    fontSize: 14,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F4F7FB',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  iconBtnOff: {
    opacity: 0.4,
  },
  toolIcon: {
    width: 18,
    height: 18,
    tintColor: '#484859',
  },
  receiverPick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#2C72FF',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  receiverPickText: {
    flex: 1,
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: '#2C72FF',
    fontSize: 14,
    marginRight: 8,
  },
  receiverAddr: {
    flex: 1,
    fontFamily: 'Satoshi Variable',
    color: '#747E87',
    fontSize: 13,
    marginLeft: 8,
  },
  emptyReceivers: {
    fontFamily: 'Satoshi Variable',
    color: '#747E87',
    fontSize: 14,
    padding: 14,
  },
  manage: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  saved: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: '#2C72FF',
    fontSize: 14,
  },
  unconfirmed: {
    fontFamily: 'Satoshi Variable',
    color: '#747E87',
    fontSize: 13,
    marginTop: 6,
  },
  quote: {
    backgroundColor: '#fff',
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    marginTop: 8,
    marginBottom: 8,
  },
  quoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  quoteRowLine: {
    borderTopWidth: 1,
    borderTopColor: '#EEF1F5',
  },
  quoteLabel: {
    flexShrink: 1,
    marginRight: 12,
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: '#747E87',
    fontSize: 14,
  },
  quoteValue: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: colors.text,
    fontSize: 14,
    textAlign: 'right',
  },
  quoteFee: {
    fontFamily: 'Satoshi Variable',
    color: '#747E87',
    fontSize: 13,
    paddingVertical: 12,
  },
  advancedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  advancedLabel: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: '#747E87',
    fontSize: 13,
  },
  chevronOpen: {
    transform: [{rotate: '270deg'}],
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  settingRowLine: {
    borderTopWidth: 1,
    borderTopColor: '#E8E8E8',
  },
  settingLabel: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: colors.text,
    fontSize: 14,
  },
  settingValue: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: '#747E87',
    fontSize: 14,
  },
  scroller: {
    flex: 1,
  },
  footer: {
    overflow: 'hidden',
    backgroundColor: colors.page,
  },
  footerContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  confirmCard: {
    backgroundColor: '#fff',
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 8,
  },
  confirmTitle: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    fontSize: 16,
    color: colors.text,
    marginBottom: 8,
  },
  confirmLine: {
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    color: colors.text,
    marginTop: 4,
  },
  confirmNote: {
    fontFamily: 'Satoshi Variable',
    fontSize: 12,
    color: '#747E87',
    marginTop: 4,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmAction: {
    flex: 1,
    marginVertical: 0,
  },
});

export default CreateSwap;
