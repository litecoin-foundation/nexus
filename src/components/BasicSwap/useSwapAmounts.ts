import {useCallback, useEffect, useRef, useState} from 'react';

import type {Reference} from '../../services/basicswap/rates';
import type {MbsxSwapFees} from '../../services/basicswap/types';

export type AmountUnit = 'coin' | 'usd';
export type AmountSide = 'from' | 'to';

// Applied whenever min_amount_to is derived rather than typed. The reference
// price is what the feed said, and a real offer sits below it by the
// counterparty's margin, so a floor set exactly at the reference would reject
// every honest offer. The glue announces the margin it allows; this is used
// until it has.
export const DEFAULT_SLIPPAGE = 0.01;
const MAX_SLIPPAGE_BPS = 500;

export const slippageFor = (maxMarginBps?: bigint | number): number =>
  maxMarginBps === undefined
    ? DEFAULT_SLIPPAGE
    : Math.min(Math.max(Number(maxMarginBps), 0), MAX_SLIPPAGE_BPS) / 10000;

export const RATE_TOLERANCE = 0.05;

export const UNCHECKED_RATE =
  "This offer is not checked against an independent rate, only the swap server's.";

type SwapAmounts = {
  fromCoin: string;
  fromUsd: string;
  toCoin: string;
  toUsd: string;
};

const EMPTY: SwapAmounts = {fromCoin: '', fromUsd: '', toCoin: '', toUsd: ''};

type AmountInput = {side: AmountSide; unit: AmountUnit; raw: string};

const coinInput = (side: AmountSide, amounts: SwapAmounts): AmountInput => ({
  side,
  unit: 'coin',
  raw: side === 'from' ? amounts.fromCoin : amounts.toCoin,
});

const num = (value: string): number | null => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const percent = (fraction: number): number =>
  Math.round(Math.abs(fraction) * 100);

export const offerSendFee = (
  offer: MbsxSwapFees & {coin_send?: string},
): string | null =>
  Number(offer.fees_bps ?? 0) > 0 &&
  Number(offer.fees_total ?? 0) > 0 &&
  offer.coin_send !== undefined &&
  offer.fees_coin === offer.coin_send
    ? offer.fees_total!
    : null;

export const offerWarning = (
  offer: MbsxSwapFees & {
    coin_send?: string;
    amount_send: string;
    amount_receive: string;
    amount_receive_after_fees?: string;
    market_amount_receive?: string;
  },
  reference?: Reference | null,
  requireReference = false,
): string | null => {
  const got = num(offer.amount_receive_after_fees ?? offer.amount_receive);
  if (got === null) {
    return 'You would receive nothing for this offer.';
  }
  const principal = num(offer.amount_send);
  const sent =
    principal === null ? null : principal + Number(offerSendFee(offer));
  if (reference) {
    if (sent === null) {
      return null;
    }
    const deviation = got / ((sent * reference.send) / reference.receive) - 1;
    return deviation < -RATE_TOLERANCE
      ? `You would receive ${percent(deviation)}% less than the ${
          reference.label
        }.`
      : null;
  }
  const market = num(offer.market_amount_receive ?? '');
  const deviation =
    market === null || principal === null || sent === null
      ? 0
      : got / (market * (sent / principal)) - 1;
  const serverWarning =
    Math.abs(deviation) > RATE_TOLERANCE
      ? `You would receive ${percent(deviation)}% ${
          deviation < 0 ? 'less' : 'more'
        } than the server's rate.`
      : null;
  return (
    [requireReference ? UNCHECKED_RATE : null, serverWarning]
      .filter(Boolean)
      .join(' ') || null
  );
};

export const coinString = (n: number | null): string => {
  if (n === null || !Number.isFinite(n) || n <= 0) {
    return '';
  }
  // The coin's own scale, so the module's parseAmount accepts it: it rejects
  // more decimals than the coin has rather than rounding.
  return n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '');
};

const usdString = (n: number | null): string =>
  n === null || !Number.isFinite(n) || n <= 0 ? '' : n.toFixed(2);

const coinFromFiat = (amount: number | null, price: number | null) =>
  coinString(amount !== null && price ? amount / price : null);

const deriveAmounts = (
  prev: SwapAmounts,
  side: AmountSide,
  unit: AmountUnit,
  raw: string,
  pFrom: number | null,
  pTo: number | null,
  fixedRate: boolean,
  slippage: number,
): SwapAmounts => {
  // The typed string is kept exactly as typed - reformatting it under the
  // cursor makes a decimal point impossible to enter.
  const typed = num(raw);
  const price = side === 'from' ? pFrom : pTo;

  // Kept unrounded.
  const sideUsdValue =
    unit === 'usd' ? typed : typed !== null && price ? typed * price : null;
  const sideCoin = unit === 'coin' ? raw : coinFromFiat(typed, price);
  const sideUsd = unit === 'usd' ? raw : usdString(sideUsdValue);

  const next = {...EMPTY};
  if (side === 'from') {
    next.fromCoin = sideCoin;
    next.fromUsd = sideUsd;
  } else {
    next.toCoin = sideCoin;
    next.toUsd = sideUsd;
  }
  if (pFrom === null || pTo === null || !fixedRate) {
    // Either the two sides cannot be related, or the user has said they
    // should not be: the other one is left alone rather than guessed at.
    return side === 'from'
      ? {...next, toCoin: prev.toCoin, toUsd: prev.toUsd}
      : {...next, fromCoin: prev.fromCoin, fromUsd: prev.fromUsd};
  }

  const usd = sideUsdValue;
  if (usd === null || usd <= 0) {
    return next;
  }
  if (side === 'from') {
    const otherUsd = usd * (1 - slippage);
    next.toUsd = usdString(otherUsd);
    next.toCoin = coinString(otherUsd / pTo);
  } else {
    const otherUsd = usd / (1 - slippage);
    next.fromUsd = usdString(otherUsd);
    next.fromCoin = coinString(otherUsd / pFrom);
  }
  return next;
};

/**
 * The four values behind two amount fields, each with a fiat twin.
 *
 * With market pricing on, the last edit determines both sides. In manual
 * mode each side is independent. Always preserve the typed field verbatim.
 */
export const useSwapAmounts = (
  priceFrom: string | undefined,
  priceTo: string | undefined,
  slippage: number = DEFAULT_SLIPPAGE,
  currency?: string,
  fixedRate = true,
) => {
  const [amounts, setAmounts] = useState<SwapAmounts>(EMPTY);
  const pFrom = priceFrom ? num(priceFrom) : null;
  const pTo = priceTo ? num(priceTo) : null;

  const typed = useRef<AmountInput | null>(null);
  const pricedIn = useRef(currency);
  useEffect(() => {
    if (pricedIn.current === currency) {
      return;
    }
    pricedIn.current = currency;
    const last = typed.current;
    if (last?.unit === 'usd') {
      typed.current = coinInput(last.side, amounts);
    }
    const fiat = (coin: string, price: number | null) => {
      const amount = num(coin);
      return usdString(amount !== null && price ? amount * price : null);
    };
    setAmounts(prev => ({
      ...prev,
      fromUsd: fiat(prev.fromCoin, pFrom),
      toUsd: fiat(prev.toCoin, pTo),
    }));
  }, [amounts, currency, pFrom, pTo]);

  // In manual mode either fiat input can be waiting for its own quote.
  // Fill only missing conversions so later polls leave the amounts alone.
  useEffect(() => {
    if (fixedRate) return;
    setAmounts(prev => {
      const fromCoin = prev.fromCoin || coinFromFiat(num(prev.fromUsd), pFrom);
      const toCoin = prev.toCoin || coinFromFiat(num(prev.toUsd), pTo);
      if (fromCoin === prev.fromCoin && toCoin === prev.toCoin) return prev;
      return {...prev, fromCoin, toCoin};
    });
  }, [fixedRate, pFrom, pTo]);

  // The form opens while the bridge is connecting. Fill the other side
  // when the first price arrives, then keep it stable across price polls.
  const activeRate = fixedRate && pFrom && pTo ? slippage : null;
  const derivedAt = useRef(activeRate);
  useEffect(() => {
    const last = typed.current;
    if (derivedAt.current === activeRate) {
      return;
    }
    derivedAt.current = activeRate;
    if (activeRate !== null && last !== null) {
      setAmounts(prev =>
        deriveAmounts(
          prev,
          last.side,
          last.unit,
          last.raw,
          pFrom,
          pTo,
          fixedRate,
          slippage,
        ),
      );
    }
  }, [activeRate, fixedRate, pFrom, pTo, slippage]);

  const setAmount = useCallback(
    (side: AmountSide, unit: AmountUnit, raw: string) => {
      typed.current = {side, unit, raw};
      setAmounts(prev =>
        deriveAmounts(prev, side, unit, raw, pFrom, pTo, fixedRate, slippage),
      );
    },
    [fixedRate, pFrom, pTo, slippage],
  );

  const recalculate = useCallback(
    (
      sendPrice?: string,
      receivePrice?: string,
      receiveChanged = true,
      nextCurrency = currency,
    ) => {
      let source = typed.current ?? coinInput('from', amounts);
      if (source.unit === 'usd' && nextCurrency !== currency) {
        source = coinInput(source.side, amounts);
      }
      if (receiveChanged && source.side === 'to' && source.unit === 'coin') {
        source = coinInput('from', amounts);
      }
      typed.current = source;
      setAmounts(prev =>
        source.raw === ''
          ? prev
          : deriveAmounts(
              prev,
              source.side,
              source.unit,
              source.raw,
              sendPrice ? num(sendPrice) : null,
              receivePrice ? num(receivePrice) : null,
              fixedRate,
              slippage,
            ),
      );
    },
    [amounts, currency, fixedRate, slippage],
  );

  const reset = useCallback(() => {
    typed.current = null;
    setAmounts(EMPTY);
  }, []);

  return {amounts, setAmount, recalculate, reset};
};
