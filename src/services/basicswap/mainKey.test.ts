import {
  birthdayFrom,
  deriveMainExtkey,
  mainKeyId,
  storedSeedKeyId,
} from './mainKey';
import {getItem} from '../../utils/keychain';

const mockPbkdf2Buffers: Buffer[] = [];
const mockSeeds: Buffer[] = [];
const mockNodes: {privateKey?: Uint8Array; chainCode: Uint8Array}[] = [];
jest.mock('bip32', () => {
  const actual = jest.requireActual('bip32');
  return {
    ...actual,
    BIP32Factory: (ecc: unknown) => {
      const bip32 = actual.BIP32Factory(ecc);
      return {
        ...bip32,
        fromSeed: (seed: Buffer, network: unknown) => {
          mockSeeds.push(seed);
          const root = bip32.fromSeed(seed, network);
          mockNodes.push(root);
          const derivePath = root.derivePath.bind(root);
          root.derivePath = (path: string) => {
            const node = derivePath(path);
            mockNodes.push(node);
            return node;
          };
          return root;
        },
      };
    },
  };
});
jest.mock('react-native-quick-crypto', () => ({
  pbkdf2: (
    password: Buffer,
    salt: Buffer,
    iterations: number,
    keylen: number,
    digest: string,
    callback: (error: Error | null, key?: Buffer) => void,
  ) => {
    mockPbkdf2Buffers.push(password);
    jest
      .requireActual('node:crypto')
      .pbkdf2(
        password,
        salt,
        iterations,
        keylen,
        digest,
        (error: Error | null, key?: Buffer) => {
          if (key) {
            mockPbkdf2Buffers.push(key);
          }
          callback(error, key);
        },
      );
  },
}));
jest.mock('../../utils/keychain', () => ({getItem: jest.fn()}));

describe('deriveMainExtkey', () => {
  it('derives the same key bip39 gave for a known phrase', async () => {
    (getItem as jest.Mock).mockResolvedValue(
      [...Array(11).fill('abandon'), 'about'].join(','),
    );
    await expect(deriveMainExtkey((await storedSeedKeyId())!)).resolves.toBe(
      '0342ffaef780000001ad8fa4aee8752e2d587d624ee7dba97a8df5bcd785276aadeb5757007583561200ebd5289699f17612d43da06d6007399c3cb88057eefcc7cdb33f74aaf327d621',
    );
  });

  it('refuses a different seed on the second Keychain read', async () => {
    (getItem as jest.Mock).mockResolvedValue(
      [...Array(11).fill('abandon'), 'about'].join(','),
    );
    const expected = (await storedSeedKeyId())!;
    (getItem as jest.Mock).mockResolvedValue(
      [...Array(11).fill('abandon'), 'zoo'].join(','),
    );
    await expect(deriveMainExtkey(expected)).rejects.toThrow('seed changed');
  });

  it('wipes the seed and key buffers it made', async () => {
    (getItem as jest.Mock).mockResolvedValue(
      [...Array(11).fill('abandon'), 'about'].join(','),
    );
    const expectedKeyId = (await storedSeedKeyId())!;
    const alloc = jest.spyOn(Buffer, 'alloc');
    mockPbkdf2Buffers.length = 0;
    mockSeeds.length = 0;
    mockNodes.length = 0;
    let out: Buffer | undefined;
    try {
      await deriveMainExtkey(expectedKeyId);
      out = alloc.mock.results
        .map(result => result.value as Buffer)
        .find(buffer => buffer.length === 74);
    } finally {
      alloc.mockRestore();
    }
    const zeroed = (bytes: Uint8Array) => bytes.every(byte => byte === 0);
    expect(mockPbkdf2Buffers).toHaveLength(2);
    expect(mockPbkdf2Buffers.every(zeroed)).toBe(true);
    expect(mockSeeds).toHaveLength(1);
    expect(zeroed(mockSeeds[0])).toBe(true);
    expect(mockNodes).toHaveLength(2);
    for (const node of mockNodes) {
      expect(zeroed(node.privateKey!)).toBe(true);
      expect(zeroed(node.chainCode)).toBe(true);
    }
    expect(zeroed(out!)).toBe(true);
  });
});

describe('mainKeyId', () => {
  const words = [...Array(11).fill('abandon'), 'about'];

  it('names the stored seed as the same words do, and no other', async () => {
    (getItem as jest.Mock).mockResolvedValue(words.join(','));
    const stored = await storedSeedKeyId();
    expect(stored).toMatch(/^[0-9a-f]{40}$/);
    await expect(mainKeyId(words)).resolves.toBe(stored);
    await expect(mainKeyId([...words.slice(0, 11), 'zoo'])).resolves.not.toBe(
      stored,
    );
  });

  it('is null with no seed stored', async () => {
    (getItem as jest.Mock).mockResolvedValue(null);
    await expect(storedSeedKeyId()).resolves.toBeNull();
  });
});

describe('birthdayFrom', () => {
  const now = Date.UTC(2027, 1, 10);

  it('is the aezeed birthday for a newer seed', () => {
    expect(birthdayFrom(6600, now)).toBe('2027-01-29');
  });

  it('includes old mainnet activity and uses genesis for an unknown birthday', () => {
    expect(birthdayFrom(6400, now)).toBe('2026-07-13');
    expect(birthdayFrom(null, now)).toBe('2009-01-03');
  });

  it('is never after today', () => {
    expect(birthdayFrom(6600, Date.UTC(2026, 10, 1))).toBe('2026-11-01');
  });
});
