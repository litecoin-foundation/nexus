import {addAmounts, feeAmounts, feeTotalBps, typedAmount} from './format';

describe('typedAmount', () => {
  it('reads a comma as the decimal point', () => {
    expect(typedAmount('0,5')).toBe('0.5');
    expect(typedAmount('0,05')).toBe('0.05');
    expect(typedAmount('12.5')).toBe('12.5');
  });

  it('refuses a second separator rather than dropping it', () => {
    expect(typedAmount('1.2.3')).toBeNull();
    expect(typedAmount('1.234,5')).toBeNull();
  });

  it('keeps only digits and the separator', () => {
    expect(typedAmount(' 1a2')).toBe('12');
    expect(typedAmount('')).toBe('');
  });
});

describe('addAmounts', () => {
  it('adds decimal amounts exactly', () => {
    expect(addAmounts('1', '0.0015')).toBe('1.0015');
    expect(addAmounts('0.1', '0.2')).toBe('0.3');
    expect(addAmounts('0.00000001', '0.99999999')).toBe('1.00000000');
  });
});

describe('feeTotalBps', () => {
  it('takes the module total, else sums what the app pays', () => {
    const fee = (bps: bigint, paid_by?: 'APP' | 'PROVIDER') => ({
      desc: 'Fee',
      bps,
      amount: '0',
      paid_by,
    });
    expect(feeTotalBps({fees_bps: 30n, fees: [fee(10n), fee(25n)]})).toBe(30);
    expect(
      feeTotalBps({fees: [fee(10n), fee(25n, 'APP'), fee(40n, 'PROVIDER')]}),
    ).toBe(35);
    expect(feeTotalBps({})).toBe(0);
  });
});

describe('feeAmounts', () => {
  it('names what the app pays in each coin, leaving out one it pays nothing in', () => {
    const fees = {
      fees_coin: 'LTC',
      fees_total: '0.01',
      fees_receive_coin: 'BTC',
      fees_receive_total: '0.0005',
    };
    expect(feeAmounts(fees)).toBe('0.01 LTC + 0.0005 BTC');
    expect(feeAmounts({...fees, fees_total: '0.00000000'})).toBe('0.0005 BTC');
    expect(feeAmounts({fees_coin: 'LTC', fees_total: '0.01'})).toBe('0.01 LTC');
    expect(feeAmounts({})).toBe('');
  });
});
