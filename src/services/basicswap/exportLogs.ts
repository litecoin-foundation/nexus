import {Platform} from 'react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';
import ReactNativeBlobUtil from 'react-native-blob-util';
import Share from 'react-native-share';
import {readLog} from 'react-native-nitro-bsx';

import {getNetwork} from './network';

import {
  getInfo,
  getSwapInfo,
  getVersion,
  isRunning,
  listDeposits,
  listRequests,
  listSwaps,
  MBSX_DATA_DIR,
  readConfig,
} from '.';
import {stringifyRpc} from '../../utils/basicswap/json';
import type {MbsxMessage} from '../../reducers/basicswap';

/**
 * What the report contains, in the words the user is asked to agree to.
 *
 * Kept beside the builder rather than in the screen so the two cannot drift:
 * a consent notice that understates what is being shared is worse than none.
 */
export const EXPORT_CONTENTS = [
  'Device platform, network, swap module version, chain heights and connection status',
  'Your public swap identity, which links your activity on the swap server',
  'Enabled coins and configured server hostnames and ports',
  'Request and swap IDs, coins, amounts, states and transaction IDs',
  'Pay-in IDs, amounts, states, deposit addresses, refund addresses and receive addresses',
  'The recent event log',
  "The app's own native log, which is detailed and may name addresses",
];

const NATIVE_LOG_LINES = 20000;

// readLog only reads Android's logcat. On iOS the module writes its log to
// debug.log in the data dir and rotates it to debug_01.log, so the older file
// comes first.
const IOS_LOG_FILES = [
  `${MBSX_DATA_DIR}/debug_01.log`,
  `${MBSX_DATA_DIR}/debug.log`,
];

// Never throws, like readLog: a report missing the native log is still useful.
export const readNativeLog = async (): Promise<string> => {
  if (Platform.OS !== 'ios') {
    return readLog(NATIVE_LOG_LINES);
  }
  try {
    let text = '';
    for (const path of IOS_LOG_FILES) {
      if (await RNFS.exists(path)) {
        text += await RNFS.readFile(path, 'utf8');
      }
    }
    if (!text) {
      return 'none: no debug.log in the swap data directory';
    }
    const lines = text.trimEnd().split('\n');
    return lines.slice(-NATIVE_LOG_LINES).join('\n');
  } catch (e) {
    return `could not be read: ${(e as Error).message}`;
  }
};

const section = (title: string, body: string) =>
  `\n## ${title}\n${body.trimEnd()}\n`;

// Server URLs may include access tokens in user information, paths or queries.
const serverHost = (value: string) => {
  try {
    return new URL(value.includes('://') ? value : `wss://${value}`).host;
  } catch {
    return undefined;
  }
};

// Fields are picked, not dumped, so private fields added to future native RPC
// responses stay out of the report.
export const buildReport = async (
  messages: MbsxMessage[],
  nativeLog: string,
): Promise<string> => {
  const info = getInfo();
  const config = await readConfig().catch(() => null);
  const report = {
    generated: new Date().toISOString(),
    platform: Platform.OS,
    osVersion: String(Platform.Version),
    network: getNetwork(),
    version: getVersion(),
    running: isRunning(),
    module: info && {
      connected: info.connected,
      databaseVersion: info.db_version,
      identity: info.identity_keyid,
      heights: Object.fromEntries(
        Object.entries(info.coins).map(([coin, row]) => [
          coin,
          row.chain_height,
        ]),
      ),
    },
    settings: config && {
      bridge: serverHost(config.bridge_host),
      coins: Object.entries(config.coins).map(([coin, row]) => ({
        coin,
        enabled: row.enabled === true,
        servers: [...row.electrumx, ...(row.monerod ?? [])].map(server =>
          serverHost(server.url),
        ),
      })),
    },
    requests:
      listRequests()?.map(request => ({
        id: request.id,
        state: request.state,
        coin_from: request.coin_from,
        coin_to: request.coin_to,
        amount_from: request.amount_from,
        min_amount_to: request.min_amount_to,
      })) ?? null,
    swaps:
      listSwaps()?.map(swap => ({
        id: swap.id,
        request_id: swap.request_id,
        state: swap.state,
        coin_from: swap.coin_from,
        coin_to: swap.coin_to,
        amount_from: swap.amount_from,
        amount_to: swap.amount_to,
        transactions: getSwapInfo(swap.id)?.txns?.map(tx => ({
          type: tx.type,
          txid: tx.txid,
          state: tx.state,
          confirmations: tx.confirms,
        })),
      })) ?? null,
    deposits:
      listDeposits()?.map(deposit => ({
        id: deposit.deposit_id,
        coin: deposit.coin,
        address: deposit.address,
        state: deposit.state,
        amount_due: deposit.amount_due,
        received: deposit.received,
        refund_address: deposit.refund_address,
        address_to: deposit.address_to,
      })) ?? null,
  };
  return [
    Object.entries(report)
      .map(([name, value]) => `${name}: ${stringifyRpc(value)}`)
      .join('\n'),
    section(
      `events (${messages.length})`,
      messages.length === 0 ? 'none' : messages.map(m => m.data).join('\n'),
    ),
    // Last, because it is by far the longest
    section('native log', nativeLog),
  ].join('\n');
};

const withReportFile = async <T>(
  messages: MbsxMessage[],
  handle: (path: string, name: string) => Promise<T>,
): Promise<T> => {
  const name = `mbsx-debug-${Date.now()}.txt`;
  const path = `${RNFS.CachesDirectoryPath}/${name}`;
  const report = await buildReport(messages, await readNativeLog());
  try {
    await RNFS.writeFile(path, report, 'utf8');
    return await handle(path, name);
  } finally {
    await RNFS.unlink(path).catch(() => {});
  }
};

/**
 * Writes the report and hands it to the share sheet.
 *
 * Nothing is uploaded: the file goes to the os, and the user picks who receives
 * it. That is the whole privacy model for now - a report that sends itself would
 * be one the user never got to read first.
 */
export const exportLogs = (messages: MbsxMessage[]): Promise<void> =>
  withReportFile(messages, async path => {
    await Share.open({
      url: `file://${path}`,
      type: 'text/plain',
      title: 'mbsx debug report',
      failOnCancel: false,
    });
  });

// Below Android 10 there is no Downloads collection, and writing the shared
// folder directly needs a storage permission the app does not hold.
export const canSaveLogs = Platform.OS === 'android' && Platform.Version >= 29;

/**
 * Writes the report to the device's Downloads and returns the file name.
 */
export const saveLogs = (messages: MbsxMessage[]): Promise<string> =>
  withReportFile(messages, async (path, name) => {
    await ReactNativeBlobUtil.MediaCollection.copyToMediaStore(
      {name, parentFolder: '', mimeType: 'text/plain'},
      'Download',
      path,
    );
    return name;
  });
