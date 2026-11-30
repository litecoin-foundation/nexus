import {DUST_THRESHOLD, isDustAmount, subunitToSats} from './satoshis';

describe('isDustAmount', () => {
  it('treats amounts below 546 sats as dust', () => {
    expect(isDustAmount(1)).toBe(true);
    expect(isDustAmount(100)).toBe(true);
    expect(isDustAmount(DUST_THRESHOLD - 1)).toBe(true);
  });

  it('allows amounts at or above the dust threshold', () => {
    expect(isDustAmount(DUST_THRESHOLD)).toBe(false);
    expect(isDustAmount(DUST_THRESHOLD + 1)).toBe(false);
    expect(isDustAmount(100000000)).toBe(false);
  });

  it('does not flag 546 sats when float error leaves it just below', () => {
    expect(isDustAmount(545.9999999999999)).toBe(false);
  });

  it('applies the same limit in every subunit', () => {
    // litecoin
    expect(isDustAmount(subunitToSats(0.00000545, 0))).toBe(true);
    expect(isDustAmount(subunitToSats(0.00000546, 0))).toBe(false);
    // lites
    expect(isDustAmount(subunitToSats(0.00545, 1))).toBe(true);
    expect(isDustAmount(subunitToSats(0.00546, 1))).toBe(false);
    // photons
    expect(isDustAmount(subunitToSats(5.45, 2))).toBe(true);
    expect(isDustAmount(subunitToSats(5.46, 2))).toBe(false);
  });
});
