import React from 'react';
import {fireEvent, render, waitFor} from '@testing-library/react-native';

import {EnrichedMarkdownText} from 'react-native-enriched-markdown';

import {ScreenSizeContext} from '../../context/screenSize';
import ConsentScreen from './ConsentScreen';

jest.mock('react-native-enriched-markdown', () =>
  require('react-native-enriched-markdown/jest'),
);
jest.mock('../../services/basicswap/rates', () => ({refreshRates: jest.fn()}));
jest.mock('../../services/basicswap/consent', () => ({
  acceptTerms: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../services/basicswap/http', () => ({
  httpGet: jest.fn((url: string) => Promise.resolve(`Text of ${url}`)),
}));
jest.mock('../../store/hooks', () => ({
  useAppSelector: (select: (state: any) => any) =>
    select({settings: {torEnabled: true}}),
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

  it('opens each page, fetched through Tor when it is on, and comes back', async () => {
    const {httpGet} = jest.requireMock('../../services/basicswap/http');
    const screen = renderScreen(jest.fn());
    for (const kind of ['terms', 'privacy', 'disclaimer']) {
      const url = `https://coreswaps.com/${kind}.md`;
      fireEvent.press(screen.getByTestId(`mbsx-consent-${kind}`));
      expect(await screen.findByText(`Text of ${url}`)).toBeTruthy();
      expect(httpGet).toHaveBeenLastCalledWith(url, true);
      fireEvent.press(screen.getByTestId('mbsx-legal-back'));
      expect(screen.getByTestId('mbsx-consent')).toBeTruthy();
    }
  });

  it('shows a failed fetch and fetches again on Try Again', async () => {
    const {httpGet} = jest.requireMock('../../services/basicswap/http');
    httpGet.mockImplementationOnce(() =>
      Promise.reject(new Error('Tor is not ready')),
    );
    const screen = renderScreen(jest.fn());
    fireEvent.press(screen.getByTestId('mbsx-consent-disclaimer'));
    expect(
      (await screen.findByTestId('mbsx-legal-error-disclaimer')).props.children,
    ).toBe("Couldn't load the Disclaimer: Tor is not ready");
    fireEvent.press(screen.getByTestId('mbsx-legal-retry'));
    expect(
      await screen.findByText('Text of https://coreswaps.com/disclaimer.md'),
    ).toBeTruthy();
  });

  it('lets the page load no images or link previews of its own', async () => {
    const screen = renderScreen(jest.fn());
    fireEvent.press(screen.getByTestId('mbsx-consent-terms'));
    await screen.findByTestId('mbsx-legal-text-terms');
    const page = screen.UNSAFE_getByType(EnrichedMarkdownText);
    expect(
      page.props.resolveImageSource({url: 'https://x.test/a.png'}),
    ).toEqual({uri: ''});
    expect(page.props.enableLinkPreview).toBe(false);
  });

  it('accepts, and stays on a failed save', async () => {
    const consent = jest.requireMock('../../services/basicswap/consent');
    const onAccepted = jest.fn();
    const screen = renderScreen(onAccepted);
    const button = screen.getByTestId('mbsx-consent-accept');
    expect(screen.getByTestId('mbsx-footer')).toContainElement(button);
    expect(screen.getByTestId('mbsx-consent')).not.toContainElement(button);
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
