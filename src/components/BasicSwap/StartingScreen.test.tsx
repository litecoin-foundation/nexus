import React from 'react';
import {Alert} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import {
  swapDataOwnershipIssue,
  clearMbsxData,
  confirmLegacyOwner,
} from '../../services/basicswap';
import mbsxReducer, {
  setConsentDue,
  setError,
  setRunning,
  setStartupStep,
} from '../../reducers/basicswap';
import StartingScreen from './StartingScreen';

jest.mock('../../services/basicswap', () => ({
  swapDataOwnershipIssue: jest.fn(() => Promise.resolve(null)),
  confirmLegacyOwner: jest.fn(() => Promise.resolve()),
  clearMbsxData: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../services/basicswap/rates', () => ({refreshRates: jest.fn()}));
jest.mock('../../services/basicswap/consent', () => ({
  LEGAL_KINDS: ['terms', 'privacy', 'disclaimer'],
  LEGAL_DOCUMENTS: {
    terms: {title: 'Terms and Conditions', url: ''},
    privacy: {title: 'Privacy Policy', url: ''},
    disclaimer: {title: 'Disclaimer', url: ''},
  },
  acceptTexts: jest.fn(() => Promise.resolve()),
  consentDue: jest.fn(() => Promise.resolve(true)),
  readAccepted: jest.fn(() => Promise.resolve(null)),
  changedKinds: jest.fn(() => []),
  fetchedTexts: jest.fn(() => ({terms: 't', privacy: 'p', disclaimer: 'd'})),
}));

const renderScreen = (onRetry = jest.fn()) => {
  const store = configureStore({
    reducer: {mbsx: mbsxReducer, settings: () => ({torEnabled: false})},
  });
  const view = render(
    <Provider store={store}>
      <StartingScreen onRetry={onRetry} />
    </Provider>,
  );
  return {store, view, onRetry};
};

describe('StartingScreen', () => {
  it('asks for consent first, even with the core running, then retries', async () => {
    const {store, view, onRetry} = renderScreen();
    act(() => {
      store.dispatch(setRunning(true));
      store.dispatch(setConsentDue(true));
    });
    fireEvent.press(view.getByTestId('mbsx-consent-accept'));
    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
    expect(store.getState().mbsx.consentDue).toBe(false);
    expect(view.queryByTestId('mbsx-consent')).toBeNull();
  });

  it('names the step the module is on', () => {
    const {store, view} = renderScreen();
    expect(view.getByText('Starting BasicSwap')).toBeTruthy();
    expect(view.queryByTestId('mbsx-starting-step')).toBeNull();

    act(() => {
      store.dispatch(setStartupStep('key'));
    });
    expect(view.getByText('Deriving the swap key')).toBeTruthy();
    act(() => {
      store.dispatch(setStartupStep('servers'));
    });
    expect(view.getByText('Connecting to relay')).toBeTruthy();
  });

  it('shows a failed start with a retry', () => {
    const {store, view, onRetry} = renderScreen();
    act(() => {
      store.dispatch(setError('mbsx failed to initialise'));
    });
    expect(view.getByText('Swaps Did Not Start')).toBeTruthy();
    expect(view.getByText('mbsx failed to initialise')).toBeTruthy();
    fireEvent.press(view.getByTestId('mbsx-starting-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("offers to clear only another seed's swap data", async () => {
    const {store, view} = renderScreen();
    await act(async () => {
      store.dispatch(setError('mbsx failed to initialise'));
    });
    expect(view.queryByTestId('mbsx-starting-clear')).toBeNull();

    (swapDataOwnershipIssue as jest.Mock).mockResolvedValueOnce('other');
    await act(async () => {
      store.dispatch(setError('The mbsx data belongs to another seed phrase'));
    });
    expect(view.getByTestId('mbsx-starting-clear')).toBeTruthy();
  });

  it('requires explicit confirmation for a legacy database', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (swapDataOwnershipIssue as jest.Mock).mockResolvedValueOnce('unverified');
    const {store, view, onRetry} = renderScreen();
    await act(async () => {
      store.dispatch(
        setError('An older swap database has no ownership record'),
      );
    });
    fireEvent.press(view.getByText('I Restored the Original Wallet'));
    expect(confirmLegacyOwner).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => {
      buttons.find(button => button.text === 'Use Original Wallet')!.onPress!();
    });
    expect(confirmLegacyOwner).toHaveBeenCalledTimes(1);
    expect(clearMbsxData).not.toHaveBeenCalled();
    expect(onRetry).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it('clears the data and retries once confirmed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (swapDataOwnershipIssue as jest.Mock).mockResolvedValueOnce('other');
    const {store, view, onRetry} = renderScreen();
    await act(async () => {
      store.dispatch(setError('The mbsx data belongs to another seed phrase'));
    });
    fireEvent.press(view.getByTestId('mbsx-starting-clear'));
    expect(clearMbsxData).not.toHaveBeenCalled();

    const buttons = alert.mock.calls[0][2]!;
    await act(async () => {
      buttons.find(button => button.text === 'Clear')!.onPress!();
    });
    expect(clearMbsxData).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it('stays up while the swap server connects', () => {
    const {store, view} = renderScreen();
    act(() => {
      store.dispatch(setStartupStep('bridge'));
      store.dispatch(setRunning(true));
    });
    expect(view.getByText('Connecting to relay')).toBeTruthy();
    act(() => {
      store.dispatch(setStartupStep('ready'));
    });
    expect(view.queryByTestId('mbsx-starting')).toBeNull();
  });

  it('is gone once the module is running', () => {
    const {store, view} = renderScreen();
    act(() => {
      store.dispatch(setRunning(true));
    });
    expect(view.queryByTestId('mbsx-starting')).toBeNull();
  });
});
