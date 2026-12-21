import * as RNFS from '@dr.pogodin/react-native-fs';
import {fileExists} from './file';

const ELECTRUM_SERVERS = [
  'electrum-us.nexuswallet.com:50002',
  'electrum-de.nexuswallet.com:50002',
  'electrum-ru.nexuswallet.com:50002',
  'ltc-electrum.cakewallet.com:50002',
  'backup.electrum-ltc.org:443',
];

const getMainnetConfig = (
  torEnabled: boolean = false,
  litecoinBackend: 'neutrino' | 'electrum' = 'electrum',
) => {
  const electrumServers = ELECTRUM_SERVERS.map(
    server => `electrum.server=${server}`,
  ).join('\n  ');

  const baseConfig = `
  [Application Options]
  debuglevel=info
  maxbackoff=2s
  norest=1
  nolisten=1
  sync-freelist=1
  accept-keysend=1
  tlsdisableautofill=1

  [Routing]
  routing.assumechanvalid=1

  [Litecoin]
  litecoin.active=1
  litecoin.mainnet=1
  litecoin.node=${litecoinBackend}

  [Neutrino]
  neutrino.addpeer=88.198.50.4:9333
  neutrino.feeurl=https://litecoinspace.org/api/v1/fees/recommended-lnd

  [electrum]
  ${electrumServers}
  electrum.resturl=https://litecoinspace.org/api
  electrum.ssl=true
  electrum.discovery=off
  `;

  if (torEnabled) {
    return (
      baseConfig +
      `

  [tor]
  tor.active=1
  tor.socks=127.0.0.1:9150
  tor.streamisolation=1`
    );
  }

  return baseConfig;
};

export const createConfig = async (
  torEnabled: boolean = false,
  litecoinBackend: 'neutrino' | 'electrum' = 'electrum',
) => {
  const lndDir = `${RNFS.DocumentDirectoryPath}/lndltc`;
  if (!(await fileExists(lndDir))) {
    await RNFS.mkdir(lndDir);
  }

  const config = getMainnetConfig(torEnabled, litecoinBackend);
  await RNFS.writeFile(`${lndDir}/lnd.conf`, config);
  return true;
};
