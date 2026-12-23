import {configureStore} from '@reduxjs/toolkit';
import * as RNFS from '@dr.pogodin/react-native-fs';

import {
  persistStore,
  persistReducer,
  type PersistedState,
  FLUSH,
  REHYDRATE,
  PAUSE,
  PERSIST,
  PURGE,
  REGISTER,
} from 'redux-persist';

import reducer from '../reducers';
import {storage} from './mmkv';
import {getBalance} from '../reducers/balance';
import {resolveCurrency} from '../reducers/settings';
import {clearTransactionCache, getTransactions} from '../reducers/transaction';
import {clearSupportSession} from '../services/support';

type SavedState = NonNullable<PersistedState> &
  Partial<ReturnType<typeof reducer>> & {
    cart?: unknown;
    giftcardcart?: unknown;
    onboarding?: {
      task?: unknown;
      downloadProgress?: unknown;
      unzipProgress?: unknown;
      lastLoadedCachePart?: unknown;
    };
  };

const restoreState = async (saved?: SavedState) => {
  if (!saved) return saved;

  // Redux Persist also rehydrates keys whose reducers have been removed.
  const restored = {...saved};
  delete restored.cart;
  delete restored.giftcardcart;
  if (saved.onboarding) {
    restored.onboarding = {...saved.onboarding};
    delete restored.onboarding.task;
    delete restored.onboarding.downloadProgress;
    delete restored.onboarding.unzipProgress;
    delete restored.onboarding.lastLoadedCachePart;
  }
  if (!saved.settings) return restored;

  // Always take the symbol from the current list, even if the code is unchanged.
  const settings = {
    ...saved.settings,
    ...resolveCurrency(saved.settings.currencyCode),
  };
  if (settings.testPaymentFiat) {
    settings.testPaymentFiat = resolveCurrency(
      settings.testPaymentFiat,
    ).currencyCode;
  }
  restored.settings = settings;
  if (settings.currencyCode === saved.settings.currencyCode) return restored;

  // Use the new currency's cached LTC rate until fresh quotes arrive.
  const rates = saved.ticker?.rates;
  const cachedRate = Number(rates?.[settings.currencyCode]);
  const rate = Number.isFinite(cachedRate) && cachedRate > 0 ? cachedRate : 0;
  if (saved.ticker) {
    restored.ticker = {
      ...saved.ticker,
      ltcRate: rate,
      buyRate: rate,
      sellRate: rate,
      isBuyRateApprox: true,
      isSellRateApprox: true,
    };
  }
  if (saved.input) {
    restored.input = {...saved.input, amount: '', fiatAmount: ''};
  }
  // Price targets are stored in USD. Only their display amounts change.
  const localPerUSD =
    settings.currencyCode === 'USD' ? 1 : rate / Number(rates?.USD);
  if (
    Number.isFinite(localPerUSD) &&
    localPerUSD > 0 &&
    Array.isArray(saved.alerts?.alerts)
  ) {
    restored.alerts = {
      ...saved.alerts,
      alerts: saved.alerts.alerts.map((alert: {value: number}) => ({
        ...alert,
        valueInLocal: Number((alert.value * localPerUSD).toFixed(1)),
      })),
    };
  }
  return restored;
};

const persistConfig = {
  key: 'root',
  storage,
  migrate: restoreState,
  timeout: 0,
  // mbsx holds a live message log and a running flag that describes the native
  // core right now. Rehydrating either would report a core that is not running.
  blacklist: ['mbsx'],
};

// uses Redux Action Logger (until devtools gets redux support)
const actionLogger =
  (_store: any) => (next: (arg0: any) => any) => (action: any) => {
    console.log('Dispatched action:', action.type);
    return next(action);
  };

// When the active wallet changes, the single shared balance/transaction view is
// stale for the newly-selected wallet. Drive off an actual selectedWalletId
// change so this covers both selectWallet AND removing the currently-selected HW
// wallet (which resets the selection to Main). Persist rehydrate/purge are
// excluded so we never wipe just-restored data or refetch during logout.
const walletSwitchMiddleware =
  (storeApi: any) => (next: (arg0: any) => any) => (action: any) => {
    const previousWalletId = storeApi.getState().wallets?.selectedWalletId;
    const result = next(action);
    const nextWalletId = storeApi.getState().wallets?.selectedWalletId;
    if (
      nextWalletId !== previousWalletId &&
      action?.type !== PURGE &&
      action?.type !== REHYDRATE
    ) {
      storeApi.dispatch(clearTransactionCache());
      storeApi.dispatch(getBalance());
      storeApi.dispatch(getTransactions());
    }
    return result;
  };

const pReducer = persistReducer(persistConfig, reducer);

export const store = configureStore({
  reducer: pReducer,
  middleware: getDefaultMiddleware =>
    getDefaultMiddleware({
      immutableCheck: {
        warnAfter: 128,
      },
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }).concat(actionLogger, walletSwitchMiddleware),
});
export const pStore = persistStore(store);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

// completely purges store!
export const purgeStore = async () => {
  const walletId = store.getState().onboarding?.uniqueId;
  await pStore.purge();
  await Promise.all([
    RNFS.unlink(`${RNFS.DocumentDirectoryPath}/mmkv/`),
    clearSupportSession(walletId).catch(() =>
      console.warn('Unable to clear the local support session'),
    ),
  ]);
};
