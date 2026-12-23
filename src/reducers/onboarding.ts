import {createAction, createSlice, PayloadAction} from '@reduxjs/toolkit';
import {PURGE} from 'redux-persist';
import Crypto from 'react-native-quick-crypto';
import {getCountry} from 'react-native-localize';

import {AppThunk} from './types';
import {setDeviceNotificationToken} from './settings';
import {generateMnemonic} from '../utils/aezeed';
import {fetchResolve} from '../utils/tor';
import {saveWalletSeed} from '../services/basicswap';
import {
  traceWalletSetup,
  traceWalletSetupFailure,
} from '../utils/walletSetupTrace';

// types
interface IOnboardingState {
  onboarding: boolean;
  isOnboarded: boolean;
  generatedSeed: string[];
  seed: string[];
  seedVerified: boolean;
  uniqueId: string;
  beingRecovered: boolean;
}

// initial state
const initialState: IOnboardingState = {
  onboarding: false,
  isOnboarded: false,
  generatedSeed: [],
  seed: [],
  seedVerified: false,
  uniqueId: '',
  beingRecovered: false,
};

const apiAuthUrl = 'https://api.nexuswallet.com/auth';

// actions
export const startOnboarding = createAction('onboarding/startOnboarding');
const finishOnboardingAction = createAction<string>(
  'onboarding/finishOnboardingAction',
);
const genSeedAction = createAction<string[]>('onboarding/genSeedAction');
const setSeedAction = createAction<string[]>('onboarding/setSeedAction');
export const setSeedVerified = createAction<boolean>(
  'onboarding/setSeedVerified',
);
export const resetSeedAction = createAction('onboarding/resetSeedAction');
const setSeedRecoveryAction = createAction<string[]>(
  'onboarding/setSeedRecoveryAction',
);
const unsetSeedRecoveryAction = createAction(
  'onboarding/unsetSeedRecoveryAction',
);
export const setRecoveryMode = createAction<boolean>(
  'onboarding/setRecoveryMode',
);

// functions
export const loginToNexusApi =
  (deviceToken: string, isIOS: boolean, osVersion: string): AppThunk =>
  async (dispatch, getState) => {
    const {uniqueId, isOnboarded} = getState().onboarding!;
    const {deviceNotificationToken, currencyCode, languageCode, torEnabled} =
      getState().settings!;
    if (isOnboarded !== true && !uniqueId && !deviceToken) {
      return;
    }
    try {
      if (!deviceNotificationToken) {
        dispatch(setDeviceNotificationToken(deviceToken));
      }

      await fetchResolve(
        `${apiAuthUrl}/login`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            appAuthKey: 'PCUgU3Vcuu4LNRdFPueKLEfsdbcSEgYFUSec4EXx3Ws79f6ckx',
            userAppUniqueId: uniqueId,
            deviceToken: deviceToken,
            isIOS,
            country: getCountry(),
            currency: currencyCode,
            lng: languageCode,
            osVersion,
          }),
        },
        torEnabled,
      );
    } catch (error) {
      console.error(error);
    }
  };

export const finishOnboarding = (): AppThunk => (dispatch, getState) => {
  const {seed} = getState().onboarding!;
  try {
    const uniqueId: string = Crypto.createHash('sha256')
      .update(seed.join(''))
      .digest('hex');

    dispatch(finishOnboardingAction(uniqueId));
    traceWalletSetup('onboarding finished');
  } catch (error) {
    traceWalletSetupFailure('finish onboarding', error);
    throw error;
  }
};

// generates a seed on initial startup
// not necessarily used if wallet is recovered
export const genSeed = (): AppThunk => async dispatch => {
  try {
    const seed = await generateMnemonic();
    dispatch(genSeedAction(seed));
  } catch (error) {
    console.error(error);
  }
};

// sets users wallet seed
export const setSeed =
  (): AppThunk<Promise<void>> => async (dispatch, getState) => {
    const {generatedSeed, beingRecovered} = getState().onboarding!;
    // Recovery already saved the provided seed.
    if (beingRecovered) {
      return;
    }
    try {
      await saveWalletSeed(generatedSeed);
    } catch (error) {
      traceWalletSetupFailure('seed save', error);
      throw error;
    }
    dispatch(setSeedAction(generatedSeed));
    traceWalletSetup('seed saved');
  };

export const setSeedRecovery =
  (seedPhrase: string[]): AppThunk =>
  async dispatch => {
    await saveWalletSeed(seedPhrase, true);
    dispatch(setSeedRecoveryAction(seedPhrase));
    dispatch(setSeedVerified(true));
  };

export const unsetSeedRecovery = (): AppThunk => dispatch => {
  dispatch(unsetSeedRecoveryAction());
};

// slicer
export const onboardingSlice = createSlice({
  name: 'onboarding',
  initialState,
  reducers: {
    startOnboarding: state => ({
      ...state,
      onboarding: true,
      isOnboarded: false,
      seed: [],
      beingRecovered: false,
    }),
    finishOnboardingAction: (state, action: PayloadAction<string>) => ({
      ...state,
      onboarding: false,
      isOnboarded: true,
      beingRecovered: false,
      uniqueId: action.payload,
    }),
    genSeedAction: (state, action: PayloadAction<string[]>) => ({
      ...state,
      generatedSeed: action.payload,
    }),
    setSeedVerified: (state, action: PayloadAction<boolean>) => ({
      ...state,
      seedVerified: action.payload,
    }),
    setSeedAction: (state, action: PayloadAction<string[]>) => ({
      ...state,
      seed: action.payload,
    }),
    resetSeedAction: state => ({
      ...state,
      seed: [],
      seedVerified: false,
    }),
    setSeedRecoveryAction: (state, action: PayloadAction<string[]>) => ({
      ...state,
      seed: action.payload,
      beingRecovered: true,
    }),
    unsetSeedRecoveryAction: state => ({
      ...state,
      beingRecovered: false,
      seedVerified: false,
    }),
    setRecoveryMode: (state, action: PayloadAction<boolean>) => ({
      ...state,
      beingRecovered: action.payload,
    }),
  },
  extraReducers: builder => {
    builder.addCase(PURGE, () => {
      return initialState;
    });
  },
});

export default onboardingSlice.reducer;
