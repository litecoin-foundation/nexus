import * as RNFS from '@dr.pogodin/react-native-fs';
import Crypto from 'react-native-quick-crypto';

import {fetchResolve, getTor, isTorReady} from '../../utils/tor';
import {MBSX_ROOT_DIR} from './config';

export type LegalKind = 'terms' | 'privacy' | 'disclaimer';

export const LEGAL_KINDS: LegalKind[] = ['terms', 'privacy', 'disclaimer'];

export const LEGAL_DOCUMENTS: Record<LegalKind, {title: string; url: string}> =
  {
    terms: {
      title: 'Terms and Conditions',
      url: 'https://coreswaps.com/terms.md',
    },
    privacy: {title: 'Privacy Policy', url: 'https://coreswaps.com/privacy.md'},
    disclaimer: {
      title: 'Disclaimer',
      url: 'https://coreswaps.com/disclaimer.md',
    },
  };

export type LegalTexts = Record<LegalKind, string>;

type Accepted = {texts: LegalTexts; acceptedAt: number};

const MAX_TEXT_LENGTH = 256 * 1024;
const FETCH_TIMEOUT_MS = 5000;
const LEGAL_DIR = `${MBSX_ROOT_DIR}/legal`;
const ACCEPTED_PATH = `${LEGAL_DIR}/accepted.json`;
const OLD_CONSENT_PATH = `${MBSX_ROOT_DIR}/terms_accepted`;

const acceptedTextPath = (kind: LegalKind) =>
  `${LEGAL_DIR}/accepted_${kind}.md`;

export const sha256Hex = (text: string): string =>
  Crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');

// The copies fetched this session: what the consent screen shows and accept stores
let fetched: LegalTexts | null = null;

export const fetchedTexts = (): LegalTexts | null => fetched;

// With Tor on, only through Tor: fetchResolve falls back to a direct fetch when Tor fails
const fetchText = async (url: string, useTor: boolean): Promise<unknown> => {
  if (!useTor) {
    return fetchResolve(url, {method: 'GET'}, false);
  }
  const tor = await getTor();
  if (!tor || !(await isTorReady())) {
    throw new Error('Tor is not ready');
  }
  const response = await tor.httpGet({url, headers: '{}', timeout_ms: 30000});
  if (response.status_code < 200 || response.status_code >= 300) {
    throw new Error(`Tor request failed with status ${response.status_code}`);
  }
  return response.body;
};

export const fetchLegalTexts = async (useTor: boolean): Promise<LegalTexts> => {
  const entries = await Promise.all(
    LEGAL_KINDS.map(async kind => {
      const text = await fetchText(LEGAL_DOCUMENTS[kind].url, useTor);
      if (
        typeof text !== 'string' ||
        text.length === 0 ||
        text.length > MAX_TEXT_LENGTH
      ) {
        throw new Error(`Could not read the ${LEGAL_DOCUMENTS[kind].title}`);
      }
      return [kind, text] as const;
    }),
  );
  return Object.fromEntries(entries) as LegalTexts;
};

// Each text is checked against the hash stored with it, so a torn write reads as nothing accepted
export const readAccepted = async (): Promise<Accepted | null> => {
  try {
    if (!(await RNFS.exists(ACCEPTED_PATH))) {
      return null;
    }
    const record = JSON.parse(await RNFS.readFile(ACCEPTED_PATH, 'utf8'));
    const texts = {} as LegalTexts;
    for (const kind of LEGAL_KINDS) {
      const text = await RNFS.readFile(acceptedTextPath(kind), 'utf8');
      if (sha256Hex(text) !== record[`${kind}_sha256`]) {
        return null;
      }
      texts[kind] = text;
    }
    return {texts, acceptedAt: Number(record.accepted_at)};
  } catch {
    return null;
  }
};

export const changedKinds = (
  texts: LegalTexts,
  accepted: LegalTexts | null,
): LegalKind[] =>
  LEGAL_KINDS.filter(
    kind =>
      accepted === null || sha256Hex(texts[kind]) !== sha256Hex(accepted[kind]),
  );

const withinTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out')), ms);
    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

// Offline or slow, the texts last accepted stand; with none accepted, swaps wait for a fetch
export const consentDue = async (useTor: boolean): Promise<boolean> => {
  const accepted = await readAccepted();
  try {
    fetched = await withinTimeout(fetchLegalTexts(useTor), FETCH_TIMEOUT_MS);
  } catch {
    fetched = null;
    return accepted === null;
  }
  return changedKinds(fetched, accepted ? accepted.texts : null).length > 0;
};

// For checks on a timer or a wake: the accepted texts, and this session's copy, never a fetch
export const consentDueLocally = async (): Promise<boolean> => {
  const accepted = await readAccepted();
  return (
    accepted === null ||
    (fetched !== null && changedKinds(fetched, accepted.texts).length > 0)
  );
};

export const acceptTexts = async (texts: LegalTexts): Promise<void> => {
  await RNFS.mkdir(LEGAL_DIR, {NSURLIsExcludedFromBackupKey: true});
  const record: {[key: string]: string | number} = {
    accepted_at: Math.floor(Date.now() / 1000),
  };
  for (const kind of LEGAL_KINDS) {
    await RNFS.writeFile(acceptedTextPath(kind), texts[kind], 'utf8');
    record[`${kind}_sha256`] = sha256Hex(texts[kind]);
  }
  await RNFS.writeFile(ACCEPTED_PATH, JSON.stringify(record), 'utf8');
  if (await RNFS.exists(OLD_CONSENT_PATH)) {
    await RNFS.unlink(OLD_CONSENT_PATH);
  }
};

// The text a legal page shows: this session's copy, else the one accepted
export const legalText = async (kind: LegalKind): Promise<string | null> => {
  if (fetched !== null) {
    return fetched[kind];
  }
  const accepted = await readAccepted();
  return accepted ? accepted.texts[kind] : null;
};
