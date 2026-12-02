import * as RNFS from '@dr.pogodin/react-native-fs';
import NitroBSX, {
  cancelWake,
  setBackgroundSwapActive,
  startBackgroundService,
  stopBackgroundService,
} from 'react-native-nitro-bsx';
import type {SignTxResult} from 'react-native-nitro-bsx';

import type {
  Deposit,
  MbsxCoinPrices,
  MbsxInfo,
  MbsxSettings,
  OffersEstimate,
  SwapDetails,
  SwapRequestDetails,
  SwapRequestSummary,
  SwapSummary,
} from './types';
import {pStore, store} from '../../store';
import {getItem, setItem} from '../../utils/keychain';
import {canUseTorOnThisDevice, startTor} from '../../utils/tor';
import {addressesCleared} from '../../reducers/basicswapAddresses';
import {mbsxCleared, setError, setRunning, setTorApplied} from '../../reducers/basicswap';
import {
  applyTorSetting,
  autoRemoveDays,
  loadOrCreateConfig,
  MBSX_DATA_DIR,
  MBSX_ROOT_DIR,
  readConfig,
  setCompiledCheck,
  updateConfig,
  withTorSetting,
  writeConfig,
} from './config';
import type {MbsxConfig} from './config';
import {
  lndUp,
  releaseAllLeases,
  releaseLeases,
  releaseOrphanLeases,
  releaseRemovedRequestLeases,
  requestIdsWithLocks,
  withPendingOutputs,
} from './leases';
import {spendableBalance} from './prevouts';
import type {FundingOutput, SelectedPrevout} from './prevouts';
import {signSwapTx} from './signTx';
import {dropSigningRecords, signingRequestIds} from './signingRecords';
import {
  APP_TYPE_NEXUS,
  deriveMainExtkey,
  mainKeyId,
  restoreBirthday,
  storedSeedKeyId,
} from './mainKey';
import {consentDueLocally} from './consent';
import {notifySignatureWait, notifySwapEnded} from './notify';
import {scheduleWakes} from './wake';

export {
  autoRemoveDays,
  coinServers,
  defaultConfig,
  electrumUrlError,
  MBSX_DATA_DIR,
  readConfig,
  serverList,
  serverUrlError,
  updateConfig,
  writeConfig,
} from './config';
export {
  recordLeases,
  releaseLeases,
  releasePrevouts,
  reservedBalance,
} from './leases';
export {confirmedSpend, forgetSigning, recordSigning} from './signingRecords';
export {restoreBirthday} from './mainKey';
export {
  displayTxid,
  fundingFeeRate,
  selectAndLeasePrevouts,
  serialisePrevout,
  spendableBalance,
  swapBalances,
} from './prevouts';
export type {FundingOutput, SelectedPrevout} from './prevouts';
export type {
  CoinConfig,
  ElectrumServer,
  MbsxConfig,
  ServerList,
  VerifyCertsMode,
} from './config';

let compiled: string[] | undefined;

// Fixed for the build, and readable before initialise()
export const isCompiled = (coin: string): boolean => {
  compiled ??= NitroBSX.getCompiledCoins();
  return compiled.includes(coin.toUpperCase());
};

setCompiledCheck(isCompiled);

// HybridNitroBSX::guarded while initialise() runs: the next read retries
const STARTING = 'The module is starting';
// BSXModule::getSwapRequestInfo and getSwapInfo for an id the module does not hold
const GONE = new Set(['Swap request not found', 'Swap not found']);

const KEY_ID_PATH = `${MBSX_ROOT_DIR}/key_id`;
const DB_PATH = `${MBSX_DATA_DIR}/db.sqlite`;
// The key id of a seed the wallet was recovered from
const SEED_RECOVERED_PATH = `${MBSX_ROOT_DIR}/seed_recovered`;
// The first start's choice, kept until a start with it initialises
const FIRST_START_PATH = `${MBSX_ROOT_DIR}/first_start`;

// sqlite3_open can leave a zero-byte placeholder after an early read. A WAL
// or rollback journal can hold recoverable data independently of the main file.
const hasSwapDatabase = async (): Promise<boolean> => {
  if (await RNFS.exists(DB_PATH)) {
    const file = await RNFS.stat(DB_PATH);
    if (!file.isFile() || file.size !== 0) {
      return true;
    }
  }
  const sidecars = await Promise.all(
    ['-wal', '-shm', '-journal'].map(suffix => RNFS.exists(DB_PATH + suffix)),
  );
  return sidecars.some(Boolean);
};

const readKeyId = async (): Promise<string | null> => {
  if (!(await RNFS.exists(KEY_ID_PATH))) {
    return null;
  }
  const owner = (await RNFS.readFile(KEY_ID_PATH, 'utf8')).trim();
  if (!/^[0-9a-f]{40}$/.test(owner)) {
    throw new Error('The swap data owner could not be verified');
  }
  return owner;
};

type KeyIds = {owner: string | null; keyId: string | null};

const readKeyIds = async (): Promise<KeyIds> => ({
  owner: await readKeyId(),
  keyId: await storedSeedKeyId(),
});

export type OwnershipIssue = 'other' | 'unverified';
const ownershipIssue = async ({
  owner,
  keyId,
}: KeyIds): Promise<OwnershipIssue | null> => {
  if (owner !== null && keyId !== null && owner !== keyId) {
    return 'other';
  }
  return owner === null && (await hasSwapDatabase()) ? 'unverified' : null;
};

export const swapDataOwnershipIssue = async () =>
  ownershipIssue(await readKeyIds());

const writeKeyId = async (keyId: string) => {
  const pending = KEY_ID_PATH + '.tmp';
  await RNFS.writeFile(pending, keyId, 'utf8');
  await RNFS.moveFile(pending, KEY_ID_PATH);
};

export const confirmLegacyOwner = () =>
  queueSeedChange(async () => {
    const ids = await readKeyIds();
    if ((await ownershipIssue(ids)) !== 'unverified' || !ids.keyId) {
      throw new Error('The wallet or its swap data changed. Open swaps again.');
    }
    await writeKeyId(ids.keyId);
  });

const seedWasRecovered = async (keyId: string | null) =>
  keyId !== null &&
  (await RNFS.exists(SEED_RECOVERED_PATH)) &&
  (await RNFS.readFile(SEED_RECOVERED_PATH, 'utf8')).trim() === keyId;

type FirstStartChoice = {recover: boolean};

const readFirstStart = async (): Promise<FirstStartChoice | null> => {
  if (!(await RNFS.exists(FIRST_START_PATH))) {
    return null;
  }
  try {
    const parsed = JSON.parse(await RNFS.readFile(FIRST_START_PATH, 'utf8'));
    return {recover: parsed?.recover === true};
  } catch {
    // Unreadable, so the default for the seed decides
    return null;
  }
};

// Null once a module has run here or the choice is made
export const firstStartDue = async (): Promise<{recovered: boolean} | null> => {
  if (
    NitroBSX.isRunning() ||
    (await readKeyId()) !== null ||
    (await hasSwapDatabase()) ||
    (await RNFS.exists(FIRST_START_PATH))
  ) {
    return null;
  }
  return {recovered: await seedWasRecovered(await storedSeedKeyId())};
};

export type FirstStartCoin = {coin: string; enabled: boolean; host: boolean};

export const firstStartCoins = async (): Promise<FirstStartCoin[]> => {
  const config = await loadOrCreateConfig();
  return Object.keys(config.coins)
    .filter(isCompiled)
    .map(coin => ({
      coin,
      enabled: config.coins[coin].enabled === true,
      host: config.coins[coin].wallet?.type === 'host',
    }));
};

export const saveFirstStart = async (
  coins: Record<string, boolean>,
  recover: boolean,
) => {
  await updateConfig(config => ({
    ...config,
    coins: Object.fromEntries(
      Object.entries(config.coins).map(([coin, settings]) => [
        coin,
        coin in coins && settings.wallet?.type !== 'host'
          ? {...settings, enabled: coins[coin]}
          : settings,
      ]),
    ),
  }));
  await RNFS.mkdir(MBSX_ROOT_DIR, {NSURLIsExcludedFromBackupKey: true});
  await RNFS.writeFile(FIRST_START_PATH, JSON.stringify({recover}), 'utf8');
};

type MbsxResult<T> = T & {error?: string};

const isStarting = (rv: {error?: string}) => rv.error === STARTING;

// The only error that says a request or swap is over; any other says nothing
export const isGone = (rv: {error?: string}) =>
  rv.error !== undefined && GONE.has(rv.error);

// isRunning() is not a readiness check: initialise() sets it before connecting
// the bridge, so it stays true after a failed start. Only a zero return from
// initialise() means the core is usable, and that is what this records.
let started = false;

export const isRunning = () => started && NitroBSX.isRunning();

const torSwitch = () => store.getState().settings.torEnabled === true;

// Nexus's Tor switch; a headless process asks before the persisted store is back.
const torPreference = (): Promise<boolean> =>
  new Promise(resolve => {
    const read = () => resolve(torSwitch());
    if (pStore.getState().bootstrapped) {
      read();
      return;
    }
    const unsubscribe = pStore.subscribe(() => {
      if (pStore.getState().bootstrapped) {
        unsubscribe();
        read();
      }
    });
  });

// tor_enabled is the navigator's, which owns the switch. Omitted, the proxy
// already in the config stands: an internal restart must not re-decide it.
// The pins a config migration made strict, learned without a chain check
const forgetMigratedPins = async (pins: MbsxConfig['forget_pins']) => {
  if (!pins?.length) {
    return;
  }
  for (const {host, port} of pins) {
    try {
      removePinnedCert(host, port);
    } catch (e) {
      console.warn(
        `mbsx kept the pin of ${host}:${port}: ${(e as Error).message}`,
      );
    }
  }
  await updateConfig(stored => {
    const next = {...stored};
    delete next.forget_pins;
    return next;
  });
};

const startOnce = async (tor_enabled?: boolean) => {
  followTorSwitch();
  // A js reload leaves the native core running with `started` reset. Re-running
  // initialise() on it would be worse than adopting what is already there.
  const ids = await readKeyIds();
  if (ids.keyId === null) {
    // Keychain may be locked during a wake or a reload of a live core.
    stop();
    throw new Error(
      'Unlock the wallet so BasicSwap can verify the seed phrase',
    );
  }
  const issue = await ownershipIssue(ids);
  if (issue) {
    stop();
    throw new Error(
      issue === 'other'
        ? 'The mbsx data belongs to another seed phrase'
        : 'An older swap database has no ownership record. Restore its original wallet before using it.',
    );
  }
  const running = NitroBSX.isRunning();
  if (running) {
    started = true;
  }
  if (running && tor_enabled === undefined) {
    return;
  }

  const config = await loadOrCreateConfig();
  if (tor_enabled !== undefined) {
    // Refusing beats starting in the clear: the user asked for tor, and on
    // armeabi-v7a Nexus has none to give.
    if (tor_enabled && !(await canUseTorOnThisDevice())) {
      if (running) {
        stop();
      }
      throw new Error('Tor is on, but this device cannot run it');
    }
    const updated = await applyTorSetting(config, tor_enabled);
    if (running) {
      if (updated === config) {
        return;
      }
      stop();
    }
  }

  // Must precede initialise(): the core can ask for a key during startup while
  // it reactivates in-flight swaps.
  installKeyProvider();
  installSigner();
  installBalanceProvider();

  await RNFS.mkdir(MBSX_ROOT_DIR, {NSURLIsExcludedFromBackupKey: true});
  if (NitroBSX.setDataDir(MBSX_DATA_DIR) !== 0) {
    throw new Error(`mbsx could not use its data directory ${MBSX_DATA_DIR}`);
  }
  // Also before initialise(): a module given its key never generates or stores
  // one, so this is what keeps the seed phrase the only thing to back up.
  NitroBSX.setAppType(APP_TYPE_NEXUS);
  emitStartup('key');
  const deriveStart = Date.now();
  const mainExtkey = await deriveMainExtkey(ids.keyId);
  console.log(`mbsx main key derived in ${Date.now() - deriveStart} ms`);
  if (NitroBSX.setMainExtkey(mainExtkey) !== 0) {
    throw new Error('mbsx could not use its main key');
  }
  const choice =
    (await readFirstStart()) ??
    (ids.owner === null ? {recover: await seedWasRecovered(ids.keyId)} : null);
  if (choice?.recover) {
    NitroBSX.setRestoreBirthday(await restoreBirthday());
  } else if (choice) {
    NitroBSX.setSkipRecovery();
  }
  if (ids.owner === null) {
    await writeKeyId(ids.keyId);
  }
  const initialiseStart = Date.now();
  const rv = await NitroBSX.initialise();
  console.log(
    `mbsx initialise returned ${rv} in ${Date.now() - initialiseStart} ms`,
  );
  if (rv !== 0) {
    throw new Error('mbsx failed to initialise');
  }
  if (await RNFS.exists(FIRST_START_PATH)) {
    await RNFS.unlink(FIRST_START_PATH);
  }
  await forgetMigratedPins(config.forget_pins);

  started = true;
  seedEndedSwaps();
  stateWatch = watchSwapStates();
  startBackgroundService();
  scheduleWakes();
  void rememberFinishedSwaps();
};

// initialise runs off the js thread, so the module refuses calls until it returns
let starting: Promise<void> | null = null;

export const start = (tor_enabled?: boolean): Promise<void> => {
  if (savingSeed) {
    return savingSeed.then(() => start(tor_enabled));
  }
  starting ??= startOnce(tor_enabled).finally(() => {
    starting = null;
  });
  return starting;
};

// Terminal states, from SwapStates::to_str in the module. Anything else — an
// unrecognised state included — counts as active: keeping the core up costs
// battery, whereas stopping mid-swap can cost the funds locked in it.
const TERMINAL_STATES = new Set([
  'COMPLETED',
  'FAILED',
  'FAILED_REFUNDED',
  'FAILED_NOTHING_TO_RECOVER',
  'FAILED_SWIPED',
  'FAILED_SWIPED_USED_MERCY',
  // Not FAILED_SWIPED_USING_MERCY: chain b is still being recovered.
  'FAILED_SWIPED_MERCY_UNUSED',
  'TIMEDOUT',
  'ABANDONED',
  'REJECTED',
  'EXPIRED',
  'ERROR',
]);

// From SwapRequestStates::to_str: no further swap will come of these.
const ENDED_REQUEST_STATES = new Set(['EXPIRED', 'REVOKED', 'ERROR']);

// A request in these can still accept an offer, so its coins may yet fund a swap.
const OPEN_REQUEST_STATES = new Set(['SENT', 'OFFER_RECEIVED']);

/**
 * Frees the coins behind any request whose swaps have all finished, and behind a
 * request that errored before producing one. Called on the same tick that
 * decides whether the core can stop, so it does not need a timer of its own.
 */
export const reconcileLeases = async () => {
  // A pre-start wallet-lock query would create a database without an owner.
  if (!isRunning()) {
    return;
  }
  // Older releases could persist signing permission before recording any
  // wallet locks. Include those ids when recovering a removal or expired swap.
  const requestIds = new Set([
    ...requestIdsWithLocks(),
    ...(await signingRequestIds()),
  ]);
  console.log(`mbsx reconciling leases of ${requestIds.size} request(s)`);
  for (const requestId of requestIds) {
    const request = getRequestInfo(requestId);
    if (request === null) {
      continue; // Core is down, so nothing is known: leave the lease alone.
    }
    if (request.error) {
      if (isGone(request)) {
        await releaseLeases(requestId);
      }
      continue;
    }
    // The module's reading, ahead of the TERMINAL_STATES copy below.
    if (request.swaps_active || OPEN_REQUEST_STATES.has(request.state)) {
      continue;
    }
    const swapIds = request.swapids ?? [];
    if (swapIds.length === 0) {
      if (ENDED_REQUEST_STATES.has(request.state)) {
        await releaseLeases(requestId);
      }
      continue;
    }
    // Every swap, not any: one request can produce several, and coins are only
    // free once none of them can still spend them.
    const allFinished = swapIds.every(swapId => {
      const swap = getSwapInfo(swapId);
      return swap !== null && TERMINAL_STATES.has(swap.state);
    });
    if (allFinished) {
      await releaseLeases(requestId);
    }
  }
  await releaseOrphanLeases();
};

export const isTerminalState = (state: string) => TERMINAL_STATES.has(state);

const PRE_ACCEPT = new Set([
  'SENT',
  'RECEIVING',
  'RECEIVED',
  'RECEIVING_ACC',
  'EXPIRED',
  'REJECTED',
]);

export const isUnderwayState = (state: string) =>
  !PRE_ACCEPT.has(state) && !TERMINAL_STATES.has(state);

// A request has no state of its own past ACCEPT_SENT: its swap carries the outcome.
export const acceptedSwap = <T extends {state: string; created_at: string}>(
  requestState: string,
  swaps: T[],
): T | undefined =>
  requestState === 'ACCEPT_SENT'
    ? (swaps.find(swap => isUnderwayState(swap.state)) ??
      sortNewestFirst(swaps).find(swap => TERMINAL_STATES.has(swap.state)))
    : undefined;

export const isEndedRequest = (
  requestState: string,
  swaps: {state: string; created_at: string}[],
) =>
  ENDED_REQUEST_STATES.has(requestState) ||
  TERMINAL_STATES.has(acceptedSwap(requestState, swaps)?.state ?? '');

export const isOpenRequestState = (state: string) =>
  OPEN_REQUEST_STATES.has(state);

const WALLET_STATES = new Set(
  [...TERMINAL_STATES].filter(
    state => state !== 'REJECTED' && state !== 'EXPIRED',
  ),
);

export const showsInWallet = (state: string) =>
  WALLET_STATES.has(state) || !TERMINAL_STATES.has(state);

const endedSwaps = new Set<string>();

const seedEndedSwaps = () => {
  for (const swap of listSwaps() ?? []) {
    if (TERMINAL_STATES.has(swap.state)) {
      endedSwaps.add(swap.id);
    }
  }
};

const notifyNewlyEnded = () => {
  for (const swap of listSwaps() ?? []) {
    if (!TERMINAL_STATES.has(swap.state) || endedSwaps.has(swap.id)) {
      continue;
    }
    endedSwaps.add(swap.id);
    if (WALLET_STATES.has(swap.state)) {
      void notifySwapEnded(swap);
    }
  }
};

/**
 * Whether anything is still in flight, answered by the module rather than by
 * reading states here.
 *
 * The swapstates table is the only definition of "finished"; TERMINAL_STATES
 * below is a copy of it, and a copy drifts - a state added to the module and not
 * here reads as active for ever, and one removed abandons a live swap.
 *
 * Needs only setDataDir, so it is equally valid before the core is started.
 */
export const hasActiveSwaps = (): boolean => {
  const rv = NitroBSX.hasActiveSwaps() as MbsxResult<{has_swaps?: boolean}>;
  if (rv.error) {
    if (!isStarting(rv)) {
      console.error('mbsx hasActiveSwaps failed:', rv.error);
    }
    // Unknown is not the same as none: a swap that cannot be read still has
    // coins locked, so this must not be what stops the core or cancels a wake.
    return true;
  }
  return rv.has_swaps === true;
};

const openRequest = (): boolean | null => {
  const requests = listRequests();
  if (requests === null) {
    return null;
  }
  return requests.some(request => isOpenRequestState(request.state));
};

export const swapActivity = (): {swaps: boolean; requests: boolean} => {
  if (starting || NitroBSX.setDataDir(MBSX_DATA_DIR) !== 0) {
    return {swaps: false, requests: false};
  }
  const rv = NitroBSX.hasActiveSwaps() as MbsxResult<{has_swaps?: boolean}>;
  return {
    swaps: !rv.error && rv.has_swaps === true,
    requests: openRequest() === true,
  };
};

export const swapInProgress = (): boolean => {
  const activity = swapActivity();
  return activity.swaps || activity.requests;
};

// Uppercase tickers, as the module reports them. A swap names its coins in its
// own chain a / chain b frame, so either field naming a coin means it is needed.
// Null when the swaps cannot be read: no coins and no answer must not look alike
// to a caller deciding whether a coin is safe to turn off.
export const coinsWithActiveSwaps = (): Set<string> | null => {
  const swaps = listSwaps();
  if (swaps === null) {
    return null;
  }
  const coins = new Set<string>();
  for (const swap of swaps) {
    if (!TERMINAL_STATES.has(swap.state)) {
      coins.add(swap.coin_from);
      coins.add(swap.coin_to);
    }
  }
  return coins;
};

export const stop = () => {
  if (!NitroBSX.isRunning()) {
    return;
  }
  stateWatch?.remove();
  stateWatch = null;
  NitroBSX.stop();
  stopBackgroundService();
  started = false;
};

// Set while the Swaps screen is mounted. A core resumed at launch has no ui above
// it and nothing to unmount, so the terminal-state watcher stops it instead -
// but it must not stop one the user is looking at.
let sectionMounted = false;
let sectionGeneration = 0;

export const mountSection = () => {
  const generation = ++sectionGeneration;
  sectionMounted = true;
  return async () => {
    if (generation !== sectionGeneration) {
      return false;
    }
    sectionMounted = false;
    // Finish the start this screen initiated before making the exit decision.
    await starting?.catch(() => undefined);
    try {
      const config = await readConfig();
      if (generation !== sectionGeneration) {
        return false;
      }
      if (config?.revoke_open_requests_on_exit) {
        await revokeOpenRequests();
      }
    } catch (error) {
      console.warn('mbsx could not revoke open requests on exit', error);
    }
    return stopIfIdle();
  };
};

// Leaving the section must not abandon a swap that has coins locked on chain,
// so the core outlives the ui that started it.
export const stopIfIdle = async () => {
  // Still here as the backstop: a request that errored before producing a swap
  // never emits a state change for the watcher to see.
  await reconcileNow();
  await rememberFinishedSwaps();
  const idle =
    isRunning() &&
    !sectionMounted &&
    !hasActiveSwaps() &&
    openRequest() === false;
  console.log(`mbsx stopIfIdle: ${idle ? 'stopping' : 'staying up'}`);
  if (!idle) {
    return false;
  }
  stop();
  return true;
};

/**
 * Starts the core at launch when the db holds an unfinished swap, since a swap
 * with timelocks running needs no ui to be watched.
 *
 * hasActiveSwaps needs only setDataDir, so nothing in flight costs one file read
 * rather than a core start.
 */
export const resumeIfNeeded = async () => {
  // A previous process may have stopped between detaching an old wallet and
  // deleting it. This directory can never contain the current wallet.
  await removeRetiredData().catch(error =>
    console.warn('mbsx could not finish old wallet cleanup', error),
  );
  if (await consentDueLocally().catch(() => true)) {
    return false;
  }
  if (isRunning() || starting) {
    return false;
  }
  if (NitroBSX.setDataDir(MBSX_DATA_DIR) !== 0) {
    console.warn(`mbsx could not use its data directory ${MBSX_DATA_DIR}`);
    return false;
  }
  const rv = NitroBSX.hasActiveSwaps() as MbsxResult<{has_swaps?: boolean}>;
  if (rv.error) {
    console.warn('mbsx could not check for swaps to resume:', rv.error);
    return false;
  }
  if (!rv.has_swaps) {
    return false;
  }
  const tor_enabled = await torPreference();
  if (tor_enabled && !(await startTor())) {
    throw new Error('Tor is on, but it could not be started');
  }
  await start(tor_enabled);
  return true;
};

let configQueue: Promise<unknown> = Promise.resolve();

/**
 * Writes a config and reinitialises the core so it takes effect.
 *
 * An active swap is not a reason to defer this: initialise() reactivates
 * everything non-terminal from sqlite, so a restart resumes rather than
 * abandons. What it must not do is leave the core down — a swap that is not
 * reactivated has nothing watching its timelocks — so a start that fails puts
 * the previous config back and starts on that instead.
 *
 * Saves run one after another, so each rolls back to the config it replaced.
 * The proxy written is the Tor switch's, never the draft's.
 */
export const applyConfig = (config: MbsxConfig): Promise<MbsxConfig> => {
  const run = configQueue.then(() => applyConfigNow(config));
  configQueue = run.catch(() => undefined);
  return run;
};

const applyConfigNow = async (draft: MbsxConfig) => {
  const previous = await readConfig();
  const config = withTorSetting(draft, await torPreference());
  await writeConfig(config);
  try {
    await restart();
  } catch (e) {
    if (previous) {
      await writeConfig(previous);
      try {
        await restart();
      } catch (rollbackError) {
        console.warn(
          'mbsx could not restart on the previous config',
          rollbackError,
        );
      }
    }
    throw e;
  }
  store.dispatch(setTorApplied(config.proxy !== undefined));
  return config;
};

let followingTor = false;

// Installed on the first start: the store is still being built when this
// module loads
const followTorSwitch = () => {
  if (followingTor) {
    return;
  }
  followingTor = true;
  let seen = torSwitch();
  store.subscribe(() => {
    const tor = torSwitch();
    if (tor === seen) {
      return;
    }
    seen = tor;
    const run = configQueue.then(async () => {
      await starting?.catch(() => undefined);
      if (!isRunning()) {
        return;
      }
      await start(tor);
      store.dispatch(setTorApplied(tor));
    });
    configQueue = run.catch((e: Error) => {
      store.dispatch(setRunning(isRunning()));
      store.dispatch(setError(e.message));
    });
  });
};

const restart = async () => {
  // start() hands back a start already in flight, which read the old config
  await starting?.catch(() => undefined);
  stop();
  await start();
};

export const reconnect = restart;

export const getVersion = () => NitroBSX.getVersionString();
export const getSqliteVersion = () => NitroBSX.getSqliteVersion();

let reconcilePending: Promise<void> | null = null;
let reconcileAgain = false;

// A second caller shares the run in flight, so a stop on its return sees its releases.
export const reconcileNow = (): Promise<void> => {
  if (reconcilePending) {
    reconcileAgain = true;
    return reconcilePending;
  }
  reconcilePending = (async () => {
    try {
      do {
        reconcileAgain = false;
        await reconcileLeases();
      } while (reconcileAgain);
    } catch (e) {
      console.warn('mbsx could not reconcile leases', e);
    } finally {
      reconcilePending = null;
    }
  })();
  return reconcilePending;
};

let stateWatch: {remove: () => void} | null = null;

/**
 * Frees a swap's coins as soon as it ends, rather than when the section closes.
 *
 * Subscribe once, above the screens: a lease outlives any of them, and leaving
 * the coins locked until lnd's own timer lapses is indistinguishable to the user
 * from the wallet losing them.
 */
const watchSwapStates = () =>
  NitroBSX.onMessage((payload: {type: string; data: string}) => {
    if (payload.type !== 'event') {
      return;
    }
    try {
      const event = JSON.parse(payload.data);
      if (event.event_type === 'WAITING_FOR_HOST_SIGNATURE') {
        void notifySignatureWait(Number(event.event_data ?? 0));
        return;
      }
      const ended =
        event.event_type === 'STATE_CHANGED'
          ? TERMINAL_STATES.has(event.event_sub_type)
          : event.event_type === 'REQUEST_STATE_CHANGED'
            ? ENDED_REQUEST_STATES.has(event.event_sub_type)
            : null;
      if (ended === null) {
        return;
      }
      if (ended) {
        if (event.event_type === 'STATE_CHANGED') {
          notifyNewlyEnded();
        }
        // stopIfIdle reconciles first, and declines while anything is active.
        void (sectionMounted ? reconcileNow() : stopIfIdle());
      }
      // Every state change, not only the last one: a swap starting changes what
      // there is to wake for as much as a swap ending. Armed on the terminal
      // state alone, a swap made while the app is open never gets an alarm - the
      // only one that did was one already in flight when start() ran.
      scheduleWakes();
      void rememberFinishedSwaps();
    } catch {
      // Not an event we can read, so not one that changes a swap's state.
    }
  });

export const onMessage = NitroBSX.onMessage;
export const onSettingsChanged = NitroBSX.onSettingsChanged;
export const onBridgeState = NitroBSX.onBridgeState;

const startupListeners = new Set<(step: string) => void>();
const emitStartup = (step: string) => {
  for (const listener of Array.from(startupListeners)) {
    listener(step);
  }
};
export const onStartup = (listener: (step: string) => void) => {
  startupListeners.add(listener);
  const subscription = NitroBSX.onStartup(listener);
  return {
    remove: () => {
      startupListeners.delete(listener);
      subscription.remove();
    },
  };
};

// Every read below reaches the native core, which is only safe once
// initialise() has run. Calling before that crashes rather than returning an
// error, so isRunning() gates all of them.
export const listSwaps = (): SwapSummary[] | null => {
  if (!isRunning()) {
    return null;
  }
  const rv = NitroBSX.listSwaps() as MbsxResult<{swaps?: SwapSummary[]}>;
  if (rv.error) {
    if (!isStarting(rv)) {
      console.error('mbsx listSwaps failed:', rv.error);
    }
    return null;
  }
  return rv.swaps ?? [];
};

const FINISHED_SWAPS_PATH = `${MBSX_DATA_DIR}/finished-swaps.json`;

export type FinishedSwap = Pick<
  SwapSummary,
  | 'id'
  | 'request_id'
  | 'coin_from'
  | 'coin_to'
  | 'amount_from'
  | 'amount_to'
  | 'participating'
  | 'state'
  | 'created_at'
>;

export const sortNewestFirst = <T extends {created_at: string}>(rows: T[]) =>
  [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

const finishedFrom = (swaps: SwapSummary[]): FinishedSwap[] =>
  sortNewestFirst(swaps)
    .filter(swap => WALLET_STATES.has(swap.state))
    .map(swap => ({
      id: swap.id,
      request_id: swap.request_id,
      coin_from: swap.coin_from,
      coin_to: swap.coin_to,
      amount_from: swap.amount_from,
      amount_to: swap.amount_to,
      participating: swap.participating,
      state: swap.state,
      created_at: swap.created_at,
    }));

export const walletSwaps = (): FinishedSwap[] | null => {
  const swaps = listSwaps();
  if (swaps === null) {
    return null;
  }
  const live = sortNewestFirst(swaps).filter(
    swap => !TERMINAL_STATES.has(swap.state),
  );
  return [...live, ...finishedFrom(swaps)];
};

let finishedWritten: string | null = null;

export const rememberFinishedSwaps = async () => {
  const swaps = listSwaps();
  if (swaps === null) {
    return;
  }
  const finished = JSON.stringify(finishedFrom(swaps));
  if (finished === finishedWritten) {
    return;
  }
  try {
    await RNFS.mkdir(MBSX_DATA_DIR).catch(() => undefined);
    await RNFS.writeFile(FINISHED_SWAPS_PATH, finished, 'utf8');
    finishedWritten = finished;
  } catch (e) {
    console.warn('mbsx could not store finished swaps', e);
  }
};

// A same-directory rename detaches the whole old wallet before recursive
// deletion. A failed deletion can then be retried without touching a new wallet.
const RETIRED_DATA_DIR = MBSX_ROOT_DIR + '.pending-removal';
let removingRetired: Promise<void> | null = null;
const removeRetiredData = (): Promise<void> => {
  removingRetired ??= RNFS.exists(RETIRED_DATA_DIR)
    .then(exists => (exists ? RNFS.unlink(RETIRED_DATA_DIR) : undefined))
    .finally(() => {
      removingRetired = null;
    });
  return removingRetired;
};

export const clearMbsxData = async () => {
  await starting?.catch(() => undefined);
  stateWatch?.remove();
  stateWatch = null;
  if (NitroBSX.isRunning()) {
    NitroBSX.stop();
  }
  started = false;
  stopBackgroundService();
  cancelWake();
  setBackgroundSwapActive(false);
  await dropSigningRecords();
  await removeRetiredData();
  if (await RNFS.exists(MBSX_ROOT_DIR)) {
    await RNFS.moveFile(MBSX_ROOT_DIR, RETIRED_DATA_DIR);
  }
  finishedWritten = null;
  store.dispatch(mbsxCleared());
  store.dispatch(addressesCleared());
  await removeRetiredData();
};

let savingSeed: Promise<void> | null = null;
const queueSeedChange = (change: () => Promise<void>): Promise<void> => {
  const previous = savingSeed ?? Promise.resolve();
  const save = previous
    .catch(() => undefined)
    .then(async () => {
      await starting?.catch(() => undefined);
      await change();
    });
  savingSeed = save;
  return save.finally(() => {
    if (savingSeed === save) {
      savingSeed = null;
    }
  });
};

// Serialize onboarding's generated and restored seeds. Swaps must never read
// one seed for their main key and another for the ownership marker.
export const saveWalletSeed = (
  words: string[],
  recovered = false,
): Promise<void> =>
  queueSeedChange(async () => {
    const owner = await readKeyId();
    const keyId = owner !== null || recovered ? await mainKeyId(words) : null;
    const seed = words.join(',');
    await setItem('SEEDPHRASE', seed);
    // The shared Keychain setter can also resolve when the native write returns
    // false. Verify the stored value before destroying another wallet's data.
    if ((await getItem('SEEDPHRASE')) !== seed) {
      throw new Error('The wallet seed could not be saved to Keychain');
    }
    if (owner !== null && keyId !== owner) {
      await clearMbsxData();
    } else {
      if (owner === null && (await hasSwapDatabase())) {
        stop();
      }
      // Missing ownership metadata never authorizes deleting the active data.
      await removeRetiredData();
    }
    if (recovered && keyId) {
      await RNFS.mkdir(MBSX_ROOT_DIR, {NSURLIsExcludedFromBackupKey: true});
      await RNFS.writeFile(SEED_RECOVERED_PATH, keyId, 'utf8');
    }
  });

export const readFinishedSwaps = async (): Promise<FinishedSwap[]> => {
  try {
    if (!(await RNFS.exists(FINISHED_SWAPS_PATH))) {
      return [];
    }
    const parsed = JSON.parse(await RNFS.readFile(FINISHED_SWAPS_PATH, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const DISMISSED_DISPUTES_PATH = `${MBSX_DATA_DIR}/dismissed-disputes.json`;
const DISMISSED_DISPUTES_KEPT = 20;
let dismissing = Promise.resolve();

export const readDismissedDisputes = async (): Promise<string[]> => {
  try {
    if (!(await RNFS.exists(DISMISSED_DISPUTES_PATH))) {
      return [];
    }
    const parsed = JSON.parse(
      await RNFS.readFile(DISMISSED_DISPUTES_PATH, 'utf8'),
    );
    return Array.isArray(parsed)
      ? parsed.filter(key => typeof key === 'string')
      : [];
  } catch {
    return [];
  }
};

export const dismissDispute = (key: string) =>
  (dismissing = dismissing.then(async () => {
    const keys = (await readDismissedDisputes()).filter(kept => kept !== key);
    keys.push(key);
    try {
      await RNFS.mkdir(MBSX_DATA_DIR).catch(() => undefined);
      await RNFS.writeFile(
        DISMISSED_DISPUTES_PATH,
        JSON.stringify(keys.slice(-DISMISSED_DISPUTES_KEPT)),
        'utf8',
      );
    } catch (e) {
      console.warn('mbsx could not store a dismissed dispute', e);
    }
  }));

export const listRequests = (): SwapRequestSummary[] | null => {
  if (!isRunning()) {
    return null;
  }
  const rv = NitroBSX.listRequests() as MbsxResult<{
    requests?: SwapRequestSummary[];
  }>;
  if (rv.error) {
    if (!isStarting(rv)) {
      console.error('mbsx listRequests failed:', rv.error);
    }
    return null;
  }
  return rv.requests ?? [];
};

export const getSwapInfo = (swapId: string): SwapDetails | null =>
  isRunning() ? (NitroBSX.getSwapInfo(swapId) as SwapDetails) : null;

export const getRequestInfo = (requestId: string): SwapRequestDetails | null =>
  isRunning()
    ? (NitroBSX.getRequestInfo(requestId) as SwapRequestDetails)
    : null;

// Null when any of them could not be read: dropping an unreadable swap would let
// the request read as finished on the strength of the ones that did answer.
const swapsOf = (request: SwapRequestDetails): SwapDetails[] | null => {
  const swaps: SwapDetails[] = [];
  for (const swapId of request.swapids ?? []) {
    const swap = getSwapInfo(swapId);
    if (swap === null || swap.error) {
      return null;
    }
    swaps.push(swap);
  }
  return swaps;
};

// Every offer it drew has ended, so nothing under it can still act.
export const requestFinished = (request: SwapRequestDetails): boolean => {
  const swaps = swapsOf(request);
  return (
    swaps !== null &&
    swaps.length > 0 &&
    swaps.every(swap => TERMINAL_STATES.has(swap.state))
  );
};

// It never came to anything: no offer is live, none is still acceptable, and a
// request with no offers at all has waited long enough to stop expecting one.
export const requestExpired = (request: SwapRequestDetails): boolean => {
  const swaps = swapsOf(request);
  if (swaps === null) {
    return false;
  }
  if (swaps.length === 0) {
    return (
      request.state === 'EXPIRED' ||
      Date.parse(`${request.expire_at}Z`) <= Date.now()
    );
  }
  return swaps.every(swap => {
    if (!TERMINAL_STATES.has(swap.state) && swap.state !== 'RECEIVED') {
      return false;
    }
    return (
      swap.state !== 'RECEIVED' ||
      Date.parse(`${swap.expire_at}Z`) <= Date.now()
    );
  });
};

/** Withdraws every open request; the module refuses any with an accepted offer. */
export const revokeOpenRequests = async (): Promise<string[]> => {
  if (!isRunning()) {
    return [];
  }
  const rv = NitroBSX.revokeOpenRequests() as MbsxResult<{revoked?: string[]}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
  return rv.revoked ?? [];
};

export const removeRequest = async (
  requestId: string,
  newlyFunded?: SelectedPrevout[],
) => {
  // Native can refuse an active request. Preserve its authorisation and its
  // reservations until the database has accepted the deletion.
  const rv = NitroBSX.removeRequest(requestId) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
  await releaseRemovedRequestLeases(requestId, newlyFunded);
};

export const PAY_IN_COINS = ['BTC', 'PART', 'FIRO', 'XMR'];

export const ENDED_DEPOSIT_STATES = new Set([
  'SPENT',
  'SWEPT',
  'EXPIRED',
  'CANCELLED',
]);

export type CoinUse = 'swap' | 'pay-in';

// What keeps each coin needed loaded: a coin turned off is no longer watched
export const coinsInUse = (): Map<string, CoinUse> | null => {
  const swaps = listSwaps();
  const deposits = listDeposits();
  if (swaps === null || deposits === null) {
    return null;
  }
  const coins = new Map<string, CoinUse>();
  for (const deposit of deposits) {
    if (!ENDED_DEPOSIT_STATES.has(deposit.state)) {
      coins.set(deposit.coin, 'pay-in');
    }
  }
  for (const swap of swaps) {
    if (!TERMINAL_STATES.has(swap.state)) {
      coins.set(swap.coin_from, 'swap');
      coins.set(swap.coin_to, 'swap');
    }
  }
  return coins;
};

export const listDeposits = (): Deposit[] | null => {
  if (!isRunning()) {
    return null;
  }
  const rv = NitroBSX.listDeposits() as MbsxResult<{deposits?: Deposit[]}>;
  if (rv.error) {
    if (!isStarting(rv)) {
      console.error('mbsx listDeposits failed:', rv.error);
    }
    return null;
  }
  return rv.deposits ?? [];
};

export const createDeposit = (data: {
  coin_from: string;
  amount_from: string;
  coin_to: string;
  min_amount_to: string;
  refund_address: string;
  address_to: string;
}): Deposit => {
  const rv = NitroBSX.createDeposit(data) as MbsxResult<Deposit>;
  if (rv.error) {
    throw new Error(rv.error);
  }
  return rv;
};

export type OffersEstimateRequest = {
  coin_from: string;
  amount_from: string;
  coin_to: string;
  min_amount_to: string;
};

export const requestOffersEstimate = (
  data: OffersEstimateRequest,
): MbsxResult<{message_id?: string; retry_in?: bigint}> => {
  if (!isRunning()) {
    return {error: 'Swaps are not running'};
  }
  return NitroBSX.requestOffersEstimate(data) as MbsxResult<{
    message_id?: string;
    retry_in?: bigint;
  }>;
};

export const getOffersEstimate = (messageId: string): OffersEstimate | null => {
  const rv = NitroBSX.getOffersEstimate(
    messageId,
  ) as MbsxResult<OffersEstimate>;
  return rv.error ? null : rv;
};

export const cancelDeposit = (depositId: string) => {
  const rv = NitroBSX.cancelDeposit(depositId) as MbsxResult<Deposit>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const rescueDeposit = (depositId: string): number => {
  const rv = NitroBSX.rescueDeposit(depositId) as MbsxResult<{swept?: number}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
  return Number(rv.swept ?? 0);
};

export type DepositTarget = {coin_to: string; address_to: string};

// A target only for a pay-in with no coin_to yet
export const requestDepositAgain = (
  deposit: Deposit,
  minAmountTo: string,
  target?: DepositTarget,
) => {
  const coinTo = target?.coin_to ?? deposit.coin_to;
  if (!coinTo) {
    throw new Error('Choose the coin to receive');
  }
  const rv = NitroBSX.requestDepositAgain(
    deposit.deposit_id,
    parseAmount(coinTo, minAmountTo),
    target?.coin_to,
    target?.address_to,
  ) as MbsxResult<Deposit>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const setDepositRefundAddress = (depositId: string, address: string) => {
  const rv = NitroBSX.setDepositRefundAddress(
    depositId,
    address,
  ) as MbsxResult<Deposit>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

// The module ignores the date for a coin it scans by address
export const rescanDeposits = (coin: string, fromDate?: string) => {
  const rv = NitroBSX.rescanDeposits(coin, fromDate) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const clearFailedBlocks = (coin: string) => {
  const rv = NitroBSX.clearFailedBlocks(coin) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const requestSwapRecovery = () => {
  const rv = NitroBSX.requestSwapRecovery() as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export type CaCert = {
  id: bigint;
  label: string;
  host: string;
  port: bigint;
};

// The three below reach only the db, not the core, so unlike the reads above
// they need no isRunning() gate - and must not have one: a missing trust anchor
// is what stops the core starting, so it has to be addable while it is down.
export const listCaCerts = (): CaCert[] => {
  const rv = NitroBSX.listCaCerts() as MbsxResult<{certs?: CaCert[]}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
  return rv.certs ?? [];
};

/**
 * An empty host makes the anchor general; naming a server confines it to that
 * one, and replaces the general anchors for it rather than adding to them.
 */
export const addCaCert = (
  label: string,
  host: string,
  port: number,
  pem: string,
) => {
  const rv = NitroBSX.addCaCert(label, host, port, pem) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const removeCaCert = (id: bigint) => {
  const rv = NitroBSX.removeCaCert(id) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export type PinnedCert = {
  host: string;
  port: bigint;
  fingerprint: string;
  first_seen: bigint;
  ca_signed: boolean;
};

export const listPinnedCerts = (): PinnedCert[] => {
  const rv = NitroBSX.listPinnedCerts() as MbsxResult<{certs?: PinnedCert[]}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
  return rv.certs ?? [];
};

export const removePinnedCert = (host: string, port: number) => {
  const rv = NitroBSX.removePinnedCert(host, port) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export type SavedAddress = {
  address: string;
  label: string;
  last_used_at: bigint;
};

// The module's address book, per network; like the certificates, these reach only the db
export const savedAddresses = (coin: string): SavedAddress[] => {
  const rv = NitroBSX.savedAddresses(coin) as MbsxResult<{
    addresses?: SavedAddress[];
  }>;
  if (rv.error) {
    throw new Error(rv.error);
  }
  return rv.addresses ?? [];
};

// A label replaces the saved one; none keeps it and marks the address used
export const rememberAddress = (
  coin: string,
  address: string,
  label?: string,
) => {
  const rv = NitroBSX.rememberAddress(coin, address, label) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const forgetAddress = (coin: string, address: string) => {
  const rv = NitroBSX.forgetAddress(coin, address) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const removeSwap = (swapId: string) => {
  const rv = NitroBSX.removeSwap(swapId) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

export const abandonSwap = (swapId: string) => {
  const rv = NitroBSX.abandonSwap(swapId) as MbsxResult<{}>;
  if (rv.error) {
    throw new Error(rv.error);
  }
};

/**
 * Removes every request the predicate selects, and reports both counts.
 *
 * One request that will not go must not stop the rest: the module refuses a
 * swap that has not ended, and a bulk removal that abandons the whole batch
 * over one of those clears nothing at all.
 */
export const removeRequests = async (
  matches: (request: SwapRequestDetails) => boolean,
) => {
  let removed = 0;
  let refused = 0;
  for (const summary of listRequests() ?? []) {
    const request = getRequestInfo(summary.id);
    if (request === null || request.error || !matches(request)) {
      continue;
    }
    try {
      await removeRequest(summary.id);
      removed += 1;
    } catch (e) {
      console.warn(`mbsx could not remove request ${summary.id}`, e);
      refused += 1;
    }
  }
  return {removed, refused};
};

const isoSeconds = (iso: unknown) => Date.parse(`${iso}Z`) / 1000;

// The latest time anything under the request moved: its own times, its swaps'
// and their events. NaN when one does not read, which no cutoff passes.
export const requestSettledAt = (
  request: SwapRequestDetails,
  swaps: SwapDetails[],
): number =>
  Math.max(
    ...[
      request.created_at,
      request.expire_at,
      ...swaps.flatMap(swap => [
        swap.created_at,
        swap.expire_at,
        ...(swap.events ?? []).map(event => event.time ?? event.created_at),
      ]),
    ].map(isoSeconds),
  );

/** Removes what Remove Finished and Remove Expired would, once settled that many days. */
export const autoRemoveRequests = (days: number, now: number) =>
  removeRequests(request => {
    if (!requestFinished(request) && !requestExpired(request)) {
      return false;
    }
    const swaps = swapsOf(request);
    return (
      swaps !== null &&
      requestSettledAt(request, swaps) <= now - days * 24 * 60 * 60
    );
  });

const AUTO_REMOVE_MS = 60 * 60 * 1000;

export const startAutoRemover = (): (() => void) => {
  let busy = false;
  const tick = async () => {
    if (busy || !isRunning()) {
      return;
    }
    busy = true;
    try {
      const days = autoRemoveDays(await readConfig());
      if (days !== null) {
        await autoRemoveRequests(days, Math.floor(Date.now() / 1000));
      }
    } catch (e) {
      console.warn('mbsx auto remove failed', e);
    } finally {
      busy = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), AUTO_REMOVE_MS);
  return () => clearInterval(timer);
};

export const describeRemoval = (
  {removed, refused}: {removed: number; refused: number},
  nothing: string,
) => {
  if (removed === 0 && refused === 0) {
    return nothing;
  }
  const count = `Removed ${removed} request${removed === 1 ? '' : 's'}`;
  return refused === 0 ? count : `${count}, ${refused} still active`;
};

export const getSettings = (): MbsxSettings | null =>
  isRunning() ? (NitroBSX.getSettings() as MbsxSettings) : null;

export const getCoinPrices = (): MbsxCoinPrices | null => {
  if (!isRunning()) {
    return null;
  }
  const rv = NitroBSX.getCoinPrices() as MbsxResult<MbsxCoinPrices>;
  if (rv.error) {
    if (!isStarting(rv)) {
      console.error('mbsx getCoinPrices failed:', rv.error);
    }
    return null;
  }
  return rv;
};

// Throws rather than returning an error map, while starting or on a failed read
export const getInfo = (): MbsxInfo | null => {
  if (!isRunning()) {
    return null;
  }
  try {
    return NitroBSX.getInfo() as MbsxInfo;
  } catch (e) {
    console.warn('mbsx getInfo failed:', e);
    return null;
  }
};

export const getMemStats = () => NitroBSX.getMemStats();

export const setSettings = (settings: Partial<MbsxSettings>) =>
  NitroBSX.setSettings(settings) as MbsxResult<{}>;

// Regtest only: clears swap and chain data but keeps settings, so a new test
// can run against a new chain without restarting the app.
export const resetState = async () => {
  // Before the wipe: afterwards nothing links the leases to a swap, and the
  // coins would stay locked until lnd expires them.
  await releaseAllLeases();
  const rv = NitroBSX.resetState() as MbsxResult<{}>;
  clearKeys();
  return rv;
};

export type SwapRequest = {
  coin_from: string;
  coin_to: string;
  // Decimal strings in whole coins. The module parses them against the coin's
  // own scale, so a value it displayed round-trips exactly and a fractional
  // amount cannot be lost to a double.
  amount_from: string;
  amount_to: string;
  address_to: string;
  // Where lock tx a's change goes, and the whole amount if the swap fails. This
  // side owns the funding, so it owns the change: p2wpkh only, which is all the
  // 20 byte wire field can carry. Omitted, the module uses its own wallet.
  change_address?: string;
  outputs: string[];
};

export const requestSwap = (request: SwapRequest) =>
  withPendingOutputs(
    request.outputs,
    () =>
      NitroBSX.requestSwap(request) as Promise<
        MbsxResult<{request_id: string}>
      >,
  );

export const getSwapFundingOutputs = (
  coin: string,
  coinTo: string,
  amount: string,
) =>
  NitroBSX.getSwapFundingOutputs(coin, coinTo, amount) as MbsxResult<{
    outputs?: FundingOutput[];
    total_fee_bps?: bigint;
    max_fee_bps?: bigint;
    fee_bps?: bigint;
    nominal_fee_bps?: bigint;
    fees_raised?: boolean;
    // Set when an output would be dust: the amount to send at least
    min_amount?: string;
    receive_fee_bps?: bigint;
    min_amount_receive?: string;
  }>;

/**
 * A decimal amount in whole coins to the coin's smallest unit, by the module's
 * own conversion — so what lnd is asked to fund is the same number the module
 * derives from the string it is sent, rather than a second implementation that
 * could disagree.
 */
export const parseAmount = (coin: string, amount: string): bigint => {
  if (!isRunning()) {
    throw new Error('Swaps are not running');
  }
  return NitroBSX.parseAmount(coin, amount);
};

// True when the core is down: nothing can judge the address then, and
// requestSwap re-checks with the same decoder.
// Native throws for a coin whose interface isn't loaded, such as one disabled
export const validateAddress = (coin: string, address: string): boolean => {
  if (!isRunning()) {
    return true;
  }
  try {
    return NitroBSX.validateAddress(coin, address);
  } catch {
    return false;
  }
};

/** What to show for an address validateAddress refuses. */
export const addressErrorText = (coin: string, address: string): string => {
  let reason = 'invalid';
  try {
    reason = NitroBSX.addressError(coin, address);
  } catch {}
  if (reason === 'base58') {
    return 'Invalid format (requires a bech32 segwit address)';
  }
  if (reason === 'witness_version') {
    return "Invalid format (Taproot isn't supported, use a segwit v0 address)";
  }
  return `Not a ${coin} address`;
};

export const acceptOffer = (offerId: string) =>
  NitroBSX.acceptOffer(offerId) as Promise<MbsxResult<{}>>;

// Nothing fills this on Nexus: the ltc wallet is a host wallet, which derives
// its own keys and signs through installSigner rather than handing keys over.
// It stays for a coin configured with a debug wallet, which would ask.
// Registering must happen once before initialise() and outlive every screen, so
// the store lives here rather than in a component.
const keys = new Map<string, string>();

export const registerKey = (key: string) => {
  keys.set(NitroBSX.getKeyID(key), key);
};

export const clearKeys = () => keys.clear();

// Only reached for key ids the module cannot derive itself: the funding prevouts
// this side owns. Everything under the mbsx extkey is resolved in the module.
export const installKeyProvider = () => {
  NitroBSX.setGetKey((keyId: string, _coin: string) => keys.get(keyId) ?? '');
};

// The module hands over whole transactions rather than asking for keys, because
// lnd will sign but never export. A throw is a refusal the module reports, its
// message as the swap's error, rather than broadcasting anything.
export const installSigner = () => {
  NitroBSX.setSignTx(
    async (psbtHex: string, coin: string): Promise<SignTxResult> => {
      if (!(await lndUp())) {
        return {outcome: 'later', tx_hex: ''};
      }
      try {
        return {outcome: 'signed', tx_hex: await signSwapTx(psbtHex, coin)};
      } catch (e) {
        // The wallet can disappear after the first probe, while FinalizePsbt
        // is still pending. Native can retry the same transaction on unlock.
        if (!(await lndUp())) {
          return {outcome: 'later', tx_hex: ''};
        }
        console.warn('mbsx could not sign a swap transaction', e);
        throw e;
      }
    },
  );
};

// The module holds no coins for a host wallet, so what it can fund is a question
// only this side can answer. A throw is what tells it the balance is unknown;
// returning 0n would read as an empty wallet, which is a different thing.
export const installBalanceProvider = () => {
  NitroBSX.setGetBalance(async (coin: string) => {
    if (coin.toUpperCase() !== 'LTC') {
      throw new Error(`mbsx asked for a ${coin} balance, which Nexus has not`);
    }
    if (!(await lndUp())) {
      throw new Error('lnd is not running');
    }
    return await spendableBalance();
  });
};
