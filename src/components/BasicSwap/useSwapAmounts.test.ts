import {act, renderHook} from '@testing-library/react-native';

import {
  DEFAULT_SLIPPAGE,
  UNCHECKED_RATE,
  coinString,
  offerWarning,
  slippageFor,
  useSwapAmounts,
} from './useSwapAmounts';

describe('slippageFor', () => {
  it('follows the glue up to the 5% cap, and 1% until it says', () => {
    expect(slippageFor(undefined)).toBe(DEFAULT_SLIPPAGE);
    expect(slippageFor(150)).toBe(0.015);
    expect(slippageFor(150n)).toBe(0.015);
    expect(slippageFor(0)).toBe(0);
    expect(slippageFor(900)).toBe(0.05);
    expect(slippageFor(-5)).toBe(0);
  });
});

describe('offerWarning', () => {
  const reference = {send: 80, receive: 100000, label: 'CoinGecko rate'};
  const offer = (receive: string, market?: string) => ({
    amount_send: '1',
    amount_receive: receive,
    market_amount_receive: market,
  });

  it('holds an offer to the independent rate, whatever the server says', () => {
    expect(offerWarning(offer('0.00072', '0.00072'), reference)).toBe(
      'You would receive 10% less than the CoinGecko rate.',
    );
    expect(offerWarning(offer('0.00078', '0.00072'), reference)).toBeNull();
    expect(offerWarning(offer('0.0009'), reference)).toBeNull();
  });

  it("falls back to the server's rate, either way", () => {
    expect(offerWarning(offer('0.9', '1'))).toBe(
      "You would receive 10% less than the server's rate.",
    );
    expect(offerWarning(offer('1.1', '1'))).toBe(
      "You would receive 10% more than the server's rate.",
    );
    expect(offerWarning(offer('0', '1'), reference)).toBe(
      'You would receive nothing for this offer.',
    );
  });

  it('says when no independent rate checked the offer', () => {
    expect(offerWarning(offer('1', '1'), null, true)).toBe(UNCHECKED_RATE);
    expect(offerWarning(offer('0.9', '1'), null, true)).toBe(
      `${UNCHECKED_RATE} You would receive 10% less than the server's rate.`,
    );
    expect(offerWarning(offer('0.00072'), reference, true)).toBe(
      'You would receive 10% less than the CoinGecko rate.',
    );
  });
});

describe('useSwapAmounts', () => {
  it('prices an amount entered during startup once, when both quotes arrive', () => {
    const {result, rerender} = renderHook(
      ({from, to}: {from: string; to: string}) =>
        useSwapAmounts(from, to, 0.01, 'USD'),
      {initialProps: {from: '', to: ''}},
    );
    act(() => result.current.setAmount('from', 'coin', '1.00'));
    expect(result.current.amounts.toCoin).toBe('');
    rerender({from: '100', to: '50000'});
    expect(result.current.amounts.fromCoin).toBe('1.00');
    expect(result.current.amounts.toCoin).toBe('0.00198');
    rerender({from: '120', to: '50000'});
    expect(result.current.amounts.toCoin).toBe('0.00198');
  });

  it('converts each manual fiat entry once when its price arrives', () => {
    const {result, rerender} = renderHook(
      ({from, to}: {from: string; to: string}) =>
        useSwapAmounts(from, to, 0.01, 'USD', false),
      {initialProps: {from: '', to: ''}},
    );
    act(() => {
      result.current.setAmount('from', 'usd', '100.00');
      result.current.setAmount('to', 'usd', '98');
    });

    rerender({from: '100', to: ''});
    expect(result.current.amounts.fromCoin).toBe('1');
    expect(result.current.amounts.toCoin).toBe('');

    rerender({from: '120', to: '50000'});
    expect(result.current.amounts).toEqual({
      fromCoin: '1',
      fromUsd: '100.00',
      toCoin: '0.00196',
      toUsd: '98',
    });
  });

  it('keeps the send amount when fees update after switching the receive coin', () => {
    const {result, rerender} = renderHook(
      ({to, fee}: {to: string; fee: number}) => useSwapAmounts('100', to, fee),
      {initialProps: {to: '50000', fee: 0.01}},
    );
    act(() => result.current.setAmount('to', 'coin', '0.001'));
    const sent = result.current.amounts.fromCoin;
    act(() => result.current.recalculate('100', '1', true));
    rerender({to: '1', fee: 0.02});
    expect(result.current.amounts.fromCoin).toBe(sent);
    expect(Number(result.current.amounts.toCoin)).toBeCloseTo(
      Number(sent) * 98,
    );
  });

  it('keeps coin units after a fiat currency change followed by a fee refresh', () => {
    const {result, rerender} = renderHook(
      ({p, currency, fee}: {p: string; currency: string; fee: number}) =>
        useSwapAmounts(p, '200', fee, currency),
      {initialProps: {p: '50', currency: 'EUR', fee: 0.01}},
    );
    act(() => result.current.setAmount('from', 'usd', '100'));
    rerender({p: '100', currency: 'USD', fee: 0.01});
    rerender({p: '100', currency: 'USD', fee: 0.02});
    expect(result.current.amounts.fromCoin).toBe('2');
    expect(result.current.amounts.fromUsd).toBe('200.00');
  });

  it('reprices the fiat twins when their currency changes, not on every price', () => {
    const {result, rerender} = renderHook(
      ({from, to, currency}: {from: string; to: string; currency: string}) =>
        useSwapAmounts(from, to, 0.01, currency),
      {initialProps: {from: '100', to: '50000', currency: 'EUR'}},
    );
    act(() => result.current.setAmount('from', 'coin', '2'));
    expect(result.current.amounts.fromUsd).toBe('200.00');

    rerender({from: '110', to: '55000', currency: 'USD'});
    const {amounts} = result.current;
    expect(amounts.fromCoin).toBe('2');
    expect(amounts.fromUsd).toBe('220.00');
    expect(amounts.toUsd).toBe((Number(amounts.toCoin) * 55000).toFixed(2));

    rerender({from: '120', to: '55000', currency: 'USD'});
    expect(result.current.amounts.fromUsd).toBe('220.00');
  });

  it('derives the other side again when the slippage changes', () => {
    const {result, rerender} = renderHook(
      ({slippage}: {slippage: number}) =>
        useSwapAmounts('100', '50000', slippage),
      {initialProps: {slippage: 0.01}},
    );
    act(() => result.current.setAmount('from', 'coin', '2'));
    expect(result.current.amounts.toCoin).toBe('0.00396');

    rerender({slippage: 0.02});
    expect(result.current.amounts.fromCoin).toBe('2');
    expect(result.current.amounts.toCoin).toBe('0.00392');
  });

  it('recalculates the receive side from the send amount at the prices given', () => {
    const {result} = renderHook(() => useSwapAmounts('100', undefined, 0.01));
    act(() => result.current.setAmount('from', 'coin', '2'));
    expect(result.current.amounts.toCoin).toBe('');

    act(() => result.current.recalculate('100', '50000'));
    expect(result.current.amounts.fromCoin).toBe('2');
    expect(result.current.amounts.toCoin).toBe('0.00396');

    act(() => result.current.recalculate('100', undefined));
    expect(result.current.amounts.toCoin).toBe('0.00396');
  });

  it('keeps a typed USD figure and reprices both coins from it', () => {
    const {result} = renderHook(() => useSwapAmounts('100', undefined, 0.01));
    act(() => result.current.setAmount('from', 'usd', '100'));
    expect(result.current.amounts.fromCoin).toBe('1');

    act(() => result.current.recalculate('80', '50000'));
    expect(result.current.amounts.fromUsd).toBe('100');
    expect(result.current.amounts.fromCoin).toBe('1.25');
    expect(result.current.amounts.toCoin).toBe('0.00198');
  });

  it('derives the coins from a USD figure typed before the send coin had a price', () => {
    const {result} = renderHook(() => useSwapAmounts(undefined, '100', 0.01));
    act(() => result.current.setAmount('from', 'usd', '50'));
    expect(result.current.amounts.fromCoin).toBe('');

    act(() => result.current.recalculate('50000', '100'));
    expect(result.current.amounts.fromCoin).toBe('0.001');
    expect(result.current.amounts.toCoin).toBe('0.495');
  });

  it('drops a typed receive amount when its coin changes, keeps it when only the send coin does', () => {
    const {result} = renderHook(() => useSwapAmounts('100', '50000', 0.01));
    act(() => result.current.setAmount('to', 'coin', '0.001'));
    const from = result.current.amounts.fromCoin;

    act(() => result.current.recalculate('100', '1', true));
    expect(result.current.amounts.fromCoin).toBe(from);
    expect(result.current.amounts.toCoin).toBe(
      coinString((Number(from) * 100 * (1 - 0.01)) / 1),
    );

    act(() => result.current.setAmount('to', 'coin', '0.001'));
    act(() => result.current.recalculate('200', '50000', false));
    expect(result.current.amounts.toCoin).toBe('0.001');
    expect(result.current.amounts.fromCoin).toBe(
      coinString((0.001 * 50000) / (1 - 0.01) / 200),
    );
  });

  it('leaves both sides alone on a recalculation with the rate unfixed', () => {
    const {result} = renderHook(() =>
      useSwapAmounts('100', '50000', 0.01, 'USD', false),
    );
    act(() => result.current.setAmount('to', 'coin', '0.001'));
    act(() => result.current.setAmount('from', 'coin', '2'));
    act(() => result.current.recalculate('100', '1'));
    expect(result.current.amounts.toCoin).toBe('0.001');
  });
});
