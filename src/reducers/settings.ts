import {createAction, createSlice} from '@reduxjs/toolkit';
import {PURGE} from 'redux-persist';
import {createSelector} from '@reduxjs/toolkit';
import memoize from 'lodash.memoize';
import {getCurrencies} from 'react-native-localize';

import {AppThunk, AppThunkBoolean} from './types';
import fiat from '../assets/fiat';
import explorers from '../assets/explorers';
import {
  litecoinToSubunit,
  satsToSubunit,
  subunitToSats,
} from '../utils/satoshis';
import {startTor, stopTor} from '../utils/tor';
import {checkFlexaCustomer, checkBuySellProviderCountry} from '../reducers/buy';

// types
interface ISettings {
  lastViewSeed: string | null;
  subunit: number;
  currencyCode: string;
  currencySymbol: string;
  defaultExplorer: string;
  mwebDefaultExplorer: string;
  languageCode: string;
  languageTag: string;
  deviceNotificationToken: string;
  notificationsEnabled: boolean;
  manualCoinSelectionEnabled: boolean;
  swapMarketRate: boolean;
  torEnabled: boolean;
  litecoinBackend: 'neutrino' | 'electrum';
  openedNotification: OpenedNotificationType;
  testPaymentActive: boolean;
  testPaymentKey: boolean;
  testPaymentMethod: string;
  testPaymentCountry: string;
  testPaymentFiat: string;
  chartMode: 'price' | 'balance';
}
type CurrencyCodeType = {
  currencyCode: string;
  currencySymbol: string;
};
type LanguageType = {
  languageCode: string;
  languageTag: string;
};
type TestPaymentType = {
  testPaymentActive: boolean;
  testPaymentKey: boolean;
  testPaymentMethod: string;
  testPaymentCountry: string;
  testPaymentFiat: string;
};
type OpenedNotificationType = {
  title: string;
  body: string;
  data: {
    [key: string]: any;
  };
} | null;

const defaultCurrency = {currencyCode: 'USD', currencySymbol: '$'};

// initial state
const initialState = {
  lastViewSeed: null,
  subunit: 0,
  ...defaultCurrency,
  defaultExplorer: 'Litecoin Space',
  mwebDefaultExplorer: 'MWEB Explorer',
  languageCode: 'en',
  languageTag: 'en-US',
  deviceNotificationToken: '',
  notificationsEnabled: false,
  manualCoinSelectionEnabled: false,
  swapMarketRate: true,
  torEnabled: false,
  litecoinBackend: 'electrum',
  openedNotification: null,
  chartMode: 'price',
} as ISettings;

// actions
const updateLastViewSeedAction = createAction<string>(
  'settings/updateLastViewSeedAction',
);
const updateSubunitAction = createAction<number>(
  'settings/updateSubunitAction',
);
const setCurrencyCodeAction = createAction<CurrencyCodeType>(
  'settings/setCurrencyCodeAction',
);
const setExplorerAction = createAction<string>('settings/setExplorerAction');
const setMWEBExplorerAction = createAction<string>(
  'settings/setMWEBExplorerAction',
);
const setLanguageAction = createAction<LanguageType>(
  'settings/setLanguageAction',
);
const setDeviceNotificationTokenAction = createAction<string>(
  'settings/setDeviceNotificationTokenAction',
);
const setOpenedNotificationAction = createAction<OpenedNotificationType>(
  'settings/setOpenedNotificationAction',
);
const enableNotificationsAction = createAction<boolean>(
  'settings/enableNotificationsAction',
);
const enableManualCoinSelectionAction = createAction<boolean>(
  'settings/enableManualCoinSelectionAction',
);
const enableTorAction = createAction<boolean>('settings/enableTorAction');
const setTestPaymentAction = createAction<TestPaymentType>(
  'settings/setTestPaymentAction',
);
const setChartModeAction = createAction<'price' | 'balance'>(
  'settings/setChartModeAction',
);
const setLitecoinBackendAction = createAction<'neutrino' | 'electrum'>(
  'settings/setLitecoinBackendAction',
);

// Codes previously offered by Nexus can also come from older device locales.
const replacementCodes: Record<string, string> = {
  BGN: 'EUR',
  BYR: 'BYN',
  EEK: 'EUR',
  HRK: 'EUR',
  LTL: 'EUR',
  LVL: 'EUR',
  VEF: 'VES',
  ZMK: 'ZMW',
};

const fiatByCode = new Map(fiat.map(item => [item.code, item]));

export const resolveCurrency = (...codes: string[]): CurrencyCodeType => {
  for (const code of codes) {
    if (typeof code !== 'string') continue;
    const key = code.toUpperCase();
    const currency = fiatByCode.get(replacementCodes[key] ?? key);
    if (currency) {
      return {
        currencyCode: currency.code,
        currencySymbol: currency.symbol_native,
      };
    }
  }
  return defaultCurrency;
};

// Historical trades retain their original denomination.
export const getCurrencySymbol = (code: string): string => {
  const key = code.toUpperCase();
  return fiatByCode.get(key)?.symbol_native ?? `${key} `;
};

export const updateLastViewSeed = (): AppThunk => dispatch => {
  const time = new Date().toJSON();
  dispatch(updateLastViewSeedAction(time));
};

export const updateSubunit =
  (index: number): AppThunk =>
  dispatch => {
    dispatch(updateSubunitAction(index));
  };

export const detectCurrencyCode = (): AppThunk => dispatch => {
  dispatch(setCurrencyCodeAction(resolveCurrency(...getCurrencies())));
};

export const setCurrencyCode =
  (currencyCode: string): AppThunk =>
  dispatch => {
    dispatch(setCurrencyCodeAction(resolveCurrency(currencyCode)));
  };

export const setExplorer =
  (explorer: string): AppThunk =>
  dispatch => {
    dispatch(setExplorerAction(explorer));
    dispatch(setMWEBExplorerAction('MWEB Explorer'));
  };

export const setLanguage =
  (languageCode: string, languageTag: string): AppThunk =>
  dispatch => {
    dispatch(setLanguageAction({languageCode, languageTag}));
  };

export const setDeviceNotificationToken =
  (deviceToken: string): AppThunk =>
  dispatch => {
    dispatch(setDeviceNotificationTokenAction(deviceToken));
  };

export const setOpenedNotification =
  (openedNotification: OpenedNotificationType): AppThunk =>
  dispatch => {
    dispatch(setOpenedNotificationAction(openedNotification));
  };

export const setNotificationsEnabled =
  (isEnabled: boolean): AppThunk =>
  dispatch => {
    dispatch(enableNotificationsAction(isEnabled));
  };

export const setManualCoinSelectionEnabled =
  (isEnabled: boolean): AppThunk =>
  dispatch => {
    dispatch(enableManualCoinSelectionAction(isEnabled));
  };

export const setTorEnabled =
  (isEnabled: boolean): AppThunkBoolean<Promise<boolean>> =>
  async dispatch => {
    const result = await (isEnabled ? startTor() : stopTor());
    if (result) {
      dispatch(enableTorAction(isEnabled));
    }
    return result;
  };

export const setTestPayment =
  (
    testPaymentActive: boolean,
    testPaymentKey: boolean,
    testPaymentMethod: string,
    testPaymentCountry: string,
    testPaymentFiat: string,
  ): AppThunk =>
  dispatch => {
    dispatch(
      setTestPaymentAction({
        testPaymentActive,
        testPaymentKey,
        testPaymentMethod,
        testPaymentCountry,
        testPaymentFiat,
      }),
    );
    dispatch(checkFlexaCustomer());
    dispatch(checkBuySellProviderCountry());
  };

export const setChartMode =
  (mode: 'price' | 'balance'): AppThunk =>
  dispatch => {
    dispatch(setChartModeAction(mode));
  };

export const setLitecoinBackend =
  (backend: 'neutrino' | 'electrum'): AppThunk =>
  dispatch => {
    dispatch(setLitecoinBackendAction(backend));
  };

// slice
export const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    updateLastViewSeedAction: (state, action) => ({
      ...state,
      lastViewSeed: action.payload,
    }),
    updateSubunitAction: (state, action) => ({
      ...state,
      subunit: action.payload,
    }),
    setCurrencyCodeAction: (state, action) => ({
      ...state,
      currencyCode: action.payload.currencyCode,
      currencySymbol: action.payload.currencySymbol,
    }),
    setExplorerAction: (state, action) => ({
      ...state,
      defaultExplorer: action.payload,
    }),
    setMWEBExplorerAction: (state, action) => ({
      ...state,
      mwebDefaultExplorer: action.payload,
    }),
    setLanguageAction: (state, action) => ({
      ...state,
      languageCode: action.payload.languageCode,
      languageTag: action.payload.languageTag,
    }),
    setDeviceNotificationTokenAction: (state, action) => ({
      ...state,
      deviceNotificationToken: action.payload,
    }),
    setOpenedNotificationAction: (state, action) => ({
      ...state,
      openedNotification: action.payload,
    }),
    enableNotificationsAction: (state, action) => ({
      ...state,
      notificationsEnabled: action.payload,
    }),
    enableManualCoinSelectionAction: (state, action) => ({
      ...state,
      manualCoinSelectionEnabled: action.payload,
    }),
    setSwapMarketRate: (state, action: {payload: boolean}) => {
      state.swapMarketRate = action.payload;
    },
    enableTorAction: (state, action) => ({
      ...state,
      torEnabled: action.payload,
    }),
    setTestPaymentAction: (state, action) => ({
      ...state,
      testPaymentActive: action.payload.testPaymentActive,
      testPaymentKey: action.payload.testPaymentKey,
      testPaymentMethod: action.payload.testPaymentMethod,
      testPaymentCountry: action.payload.testPaymentCountry,
      testPaymentFiat: action.payload.testPaymentFiat,
    }),
    setChartModeAction: (state, action) => ({
      ...state,
      chartMode: action.payload,
    }),
    setLitecoinBackendAction: (state, action) => ({
      ...state,
      litecoinBackend: action.payload,
    }),
  },
  extraReducers: builder => {
    builder.addCase(PURGE, () => {
      return initialState;
    });
  },
});

export const {setSwapMarketRate} = settingsSlice.actions;

// selectors
export const litecoinToSubunitSelector = createSelector(
  state => state.settings.subunit,
  subunit =>
    memoize((amount: number) => {
      return litecoinToSubunit(amount, subunit);
    }),
);

export const subunitToSatsSelector = createSelector(
  state => state.settings.subunit,
  subunit =>
    memoize((satoshi: number) => {
      return subunitToSats(satoshi, subunit);
    }),
);

export const satsToSubunitSelector = createSelector(
  state => state.settings.subunit,
  subunit =>
    memoize((satoshi: number) => {
      return satsToSubunit(satoshi, subunit);
    }),
);

export const subunitSymbolSelector = createSelector(
  state => state.settings.subunit,
  subunit => {
    switch (subunit) {
      case 0: // litecoin
        return 'Ł';
      case 1: // lites
        return 'ł';
      case 2: // photons
        return 'mł';
      default:
        // always default litecoin
        return 'Ł';
    }
  },
);

export const subunitCodeSelector = createSelector(
  state => state.settings.subunit,
  subunit => {
    switch (subunit) {
      case 0: // litecoin
        return 'LTC';
      case 1: // lites
        return 'lites';
      case 2: // photons
        return 'photons';
      default:
        // always default litecoin
        return 'LTC';
    }
  },
);

export const currencySymbolSelector = createSelector(
  state => state.settings.currencySymbol,
  currencySymbol => {
    return currencySymbol;
  },
);

export const defaultExplorerSelector = createSelector(
  [state => state.settings.defaultExplorer, (state, txHash) => txHash],
  (defaultExplorer, txHash) => {
    const explorerObject = explorers.find(e => e.key === defaultExplorer);
    switch (defaultExplorer) {
      case 'Litecoin Space':
      case 'Blockchair':
      case 'Bitinfocharts':
      case 'Blockcypher':
      case 'Litecoinblockexplorer':
      case 'MWEB Explorer':
        return explorerObject!.tx + txHash;
      default:
        return explorers[0].tx + txHash;
    }
  },
);

export const mwebDefaultExplorerSelector = createSelector(
  [
    state => state.settings.mwebDefaultExplorer,
    (state, blockHeight) => blockHeight,
  ],
  (mwebDefaultExplorer, blockHeight) => {
    const explorerObject = explorers.find(e => e.key === mwebDefaultExplorer);

    switch (mwebDefaultExplorer) {
      case 'MWEB Explorer':
        return explorerObject!.block + blockHeight;
      default:
        return explorerObject!.block + blockHeight;
    }
  },
);

export default settingsSlice.reducer;
