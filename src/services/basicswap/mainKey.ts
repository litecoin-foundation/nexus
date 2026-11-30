import ecc from '@bitcoinerlab/secp256k1';
import {BIP32Factory, BIP32Interface} from 'bip32';
import {pbkdf2} from 'react-native-quick-crypto';

import {decodeSeed} from '../../utils/aezeed';
import {getItem} from '../../utils/keychain';
import {LITECOIN} from '../../utils/litecoin';

const bip32 = BIP32Factory(ecc);

// Must match AppTypes::NEXUS in the module: it is a level of every key path the
// module derives, so a change here moves every key.
export const APP_TYPE_NEXUS = 1;

export const MBSX_MAIN_KEY_PATH = `m/44445555'/0'/${APP_TYPE_NEXUS}'`;

const EXTKEY_SIZE = 74;

// bip39.mnemonicToSeed done natively: its pure-js PBKDF2 holds the js thread
// for over a second.
const mnemonicToSeed = (mnemonic: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const password = Buffer.from(mnemonic.normalize('NFKD'), 'utf8');
    pbkdf2(
      password,
      Buffer.from('mnemonic', 'utf8'),
      2048,
      64,
      'sha512',
      (error, key) => {
        password.fill(0);
        if (error || !key) {
          reject(error);
          return;
        }
        const seed = Buffer.from(key);
        key.fill(0);
        resolve(seed);
      },
    );
  });

// depth[1] | parent fingerprint[4] | child number[4 BE] | chaincode[32] |
// 0x00 | privkey[32], matching ExtKey::encodeV. Not base58: the module has no
// business negotiating Ltpv/zprv version bytes.
const serialiseExtkey = (node: BIP32Interface): string => {
  if (!node.privateKey) {
    throw new Error('mbsx main key must be private');
  }
  const out = Buffer.alloc(EXTKEY_SIZE);
  out[0] = node.depth;
  out.writeUInt32BE(node.parentFingerprint, 1);
  out.writeUInt32BE(node.index, 5);
  out.set(node.chainCode, 9);
  out[41] = 0;
  out.set(node.privateKey, 42);
  const hex = out.toString('hex');
  out.fill(0);
  return hex;
};

const wipeNode = (node: BIP32Interface) => {
  node.privateKey?.fill(0);
  node.chainCode.fill(0);
};

// Read through bip39 rather than aezeed: this is a side tree, so all that
// matters is that the same words always reach it.
const withMainNode = async <T>(
  words: string[],
  read: (node: BIP32Interface) => T,
): Promise<T> => {
  const seed = await mnemonicToSeed(words.join(' '));
  const root = bip32.fromSeed(seed, LITECOIN);
  seed.fill(0);
  const node = root.derivePath(MBSX_MAIN_KEY_PATH);
  try {
    return read(node);
  } finally {
    wipeNode(root);
    wipeNode(node);
  }
};

const nodeKeyId = (node: BIP32Interface): string =>
  Buffer.from(node.identifier).toString('hex');

/**
 * The module's main extended key, derived from the same seed phrase the wallet
 * recovers from. Nothing about mbsx needs backing up separately as a result.
 */
export const deriveMainExtkey = async (
  expectedKeyId: string,
): Promise<string> => {
  const stored = await getItem('SEEDPHRASE');
  if (!stored) {
    throw new Error('No seed phrase, cannot derive the mbsx key');
  }
  return withMainNode(stored.split(','), node => {
    if (nodeKeyId(node) !== expectedKeyId) {
      throw new Error('The wallet seed changed while starting BasicSwap');
    }
    return serialiseExtkey(node);
  });
};

export const mainKeyId = (words: string[]): Promise<string> =>
  withMainNode(words, nodeKeyId);

export const storedSeedKeyId = async (): Promise<string | null> => {
  const stored = await getItem('SEEDPHRASE');
  return stored ? mainKeyId(stored.split(',')) : null;
};

// An aezeed birthday counts whole days from Bitcoin's genesis block
const BITCOIN_GENESIS_SECONDS = 1231006505;

const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const birthdayFrom = (aezeedDays: number | null, nowMs: number) => {
  // Unknown birthdays must include activity from early mainnet builds, too.
  const birthday = utcDate(
    (BITCOIN_GENESIS_SECONDS + (aezeedDays ?? 0) * 86400) * 1000,
  );
  const today = utcDate(nowMs);
  return birthday < today ? birthday : today;
};

/** Where the module's restore scans begin for the stored seed. */
export const restoreBirthday = async (): Promise<string> => {
  const stored = await getItem('SEEDPHRASE');
  const days: number | null = stored
    ? await decodeSeed(stored.split(',')).then(
        (decoded: {birthday: number}) => decoded.birthday,
        () => null,
      )
    : null;
  return birthdayFrom(days, Date.now());
};
