import NitroBSX from 'react-native-nitro-bsx';

import {addressErrorText, start, validateAddress} from './index';

jest.mock('react-native-nitro-bsx', () => ({
  __esModule: true,
  default: {
    isRunning: jest.fn(() => true),
    validateAddress: jest.fn(),
    addressError: jest.fn(),
  },
}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  exists: jest.fn(async () => false),
}));
jest.mock('react-native-nitro-lndltc', () => ({}));
jest.mock('../../store', () => ({
  pStore: {},
  store: {
    getState: () => ({settings: {torEnabled: false}}),
    subscribe: jest.fn(),
  },
}));
jest.mock('../../utils/tor', () => ({}));
jest.mock('./mainKey', () => ({
  storedSeedKeyId: jest.fn(async () => 'a'.repeat(40)),
}));
jest.mock('./notify', () => ({}));
jest.mock('./wake', () => ({}));

const nativeValidate = NitroBSX.validateAddress as jest.Mock;
const nativeError = NitroBSX.addressError as jest.Mock;

describe('validateAddress', () => {
  beforeAll(() => start());

  it('passes through what native decides', () => {
    nativeValidate.mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(validateAddress('LTC', 'ltc1good')).toBe(true);
    expect(validateAddress('LTC', 'ltc1bad')).toBe(false);
  });

  it('is false for a coin native has no interface for', () => {
    nativeValidate.mockImplementationOnce(() => {
      throw new Error("Unable to get coin interface for 'XMR'");
    });
    expect(validateAddress('XMR', 'an-xmr-address')).toBe(false);
  });
});

describe('addressErrorText', () => {
  it('says which format the coin needs', () => {
    nativeError.mockReturnValueOnce('witness_version');
    expect(addressErrorText('BTC', 'bc1ptaproot')).toBe(
      "Invalid format (Taproot isn't supported, use a segwit v0 address)",
    );
    nativeError.mockReturnValueOnce('integrated');
    expect(addressErrorText('XMR', '4integrated')).toBe(
      "Invalid format (integrated addresses aren't supported, use a standard address or subaddress)",
    );
  });

  it('names the coin for anything else', () => {
    nativeError.mockReturnValueOnce('invalid');
    expect(addressErrorText('LTC', 'junk')).toBe('Not a LTC address');
    nativeError.mockImplementationOnce(() => {
      throw new Error("Unable to get coin interface for 'XMR'");
    });
    expect(addressErrorText('XMR', 'junk')).toBe('Not a XMR address');
  });
});
