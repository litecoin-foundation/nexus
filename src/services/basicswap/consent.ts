import * as RNFS from '@dr.pogodin/react-native-fs';

import {MBSX_ROOT_DIR} from './config';

export const TERMS_VERSION = 1;

const CONSENT_PATH = `${MBSX_ROOT_DIR}/terms_accepted`;

export const consentDue = async (): Promise<boolean> => {
  if (!(await RNFS.exists(CONSENT_PATH))) {
    return true;
  }
  try {
    const accepted = JSON.parse(await RNFS.readFile(CONSENT_PATH, 'utf8'));
    return !(Number(accepted.version) >= TERMS_VERSION);
  } catch {
    return true;
  }
};

export const acceptTerms = async (): Promise<void> => {
  await RNFS.mkdir(MBSX_ROOT_DIR, {NSURLIsExcludedFromBackupKey: true});
  await RNFS.writeFile(
    CONSENT_PATH,
    JSON.stringify({
      version: TERMS_VERSION,
      accepted_at: Math.floor(Date.now() / 1000),
    }),
    'utf8',
  );
};
