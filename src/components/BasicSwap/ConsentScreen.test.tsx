import React from 'react';
import {fireEvent, render, waitFor} from '@testing-library/react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import ConsentScreen from './ConsentScreen';
import {PRIVACY_TEXT, TERMS_TEXT} from '../../assets/basicswap/legalTexts';

jest.mock('../../services/basicswap/rates', () => ({refreshRates: jest.fn()}));
jest.mock('../../services/basicswap/consent', () => ({
  acceptTerms: jest.fn(() => Promise.resolve()),
}));

const screenSize = {width: 400, height: 800};

const renderScreen = (onAccepted: () => void) =>
  render(
    <ScreenSizeContext.Provider value={screenSize as any}>
      <ConsentScreen onAccepted={onAccepted} />
    </ScreenSizeContext.Provider>,
  );

describe('ConsentScreen', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens each page and comes back', () => {
    const screen = renderScreen(jest.fn());
    for (const [kind, text] of [
      ['terms', TERMS_TEXT],
      ['privacy', PRIVACY_TEXT],
    ]) {
      fireEvent.press(screen.getByTestId(`mbsx-consent-${kind}`));
      expect(screen.getByTestId(`mbsx-legal-text-${kind}`).props.children).toBe(
        text,
      );
      fireEvent.press(screen.getByTestId('mbsx-legal-back'));
      expect(screen.getByTestId('mbsx-consent')).toBeTruthy();
    }
  });

  it('accepts, and stays on a failed save', async () => {
    const consent = jest.requireMock('../../services/basicswap/consent');
    const onAccepted = jest.fn();
    const screen = renderScreen(onAccepted);
    consent.acceptTerms.mockImplementationOnce(() =>
      Promise.reject(new Error('disk full')),
    );
    fireEvent.press(screen.getByTestId('mbsx-consent-accept'));
    expect(
      (await screen.findByTestId('mbsx-consent-error')).props.children,
    ).toBe('disk full');
    expect(onAccepted).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('mbsx-consent-accept'));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(consent.acceptTerms).toHaveBeenCalledTimes(2);
  });
});
