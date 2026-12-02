import React from 'react';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import {
  fireEvent,
  render,
  waitFor,
  within,
} from '@testing-library/react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import ConsentScreen from './ConsentScreen';

const mockTexts = {
  terms: '# Terms\n',
  privacy: '# Privacy\n',
  disclaimer: '# Disclaimer\n',
};
let mockFetched: typeof mockTexts | null = mockTexts;
let mockAccepted: typeof mockTexts | null = null;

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
  fetchedTexts: jest.fn(() => mockFetched),
  readAccepted: jest.fn(() =>
    Promise.resolve(mockAccepted ? {texts: mockAccepted, acceptedAt: 1} : null),
  ),
  changedKinds: jest.fn(
    (texts: typeof mockTexts, accepted: typeof mockTexts | null) =>
      (['terms', 'privacy', 'disclaimer'] as const).filter(
        kind => accepted === null || texts[kind] !== accepted[kind],
      ),
  ),
  legalText: jest.fn((kind: keyof typeof mockTexts) =>
    Promise.resolve(mockFetched ? mockFetched[kind] : null),
  ),
}));

const screenSize = {width: 400, height: 800};

const renderScreen = (onAccepted: () => void) => {
  const store = configureStore({
    reducer: {settings: () => ({torEnabled: true})},
  });
  return render(
    <Provider store={store}>
      <ScreenSizeContext.Provider value={screenSize as any}>
        <ConsentScreen onAccepted={onAccepted} />
      </ScreenSizeContext.Provider>
    </Provider>,
  );
};

describe('ConsentScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetched = mockTexts;
    mockAccepted = null;
  });

  it('opens each of the three pages and comes back', async () => {
    const screen = renderScreen(jest.fn());
    for (const kind of ['terms', 'privacy', 'disclaimer'] as const) {
      fireEvent.press(screen.getByTestId(`mbsx-consent-${kind}`));
      const page = await screen.findByTestId(`mbsx-legal-text-${kind}`);
      expect(within(page).getByText(mockTexts[kind].slice(2, -1))).toBeTruthy();
      expect(screen.queryByTestId(`mbsx-legal-diff-${kind}`)).toBeNull();
      fireEvent.press(screen.getByTestId('mbsx-legal-back'));
      expect(screen.getByTestId('mbsx-consent')).toBeTruthy();
    }
  });

  it('accepts the texts shown, and stays on a failed save', async () => {
    const consent = jest.requireMock('../../services/basicswap/consent');
    const onAccepted = jest.fn();
    const screen = renderScreen(onAccepted);
    consent.acceptTexts.mockImplementationOnce(() =>
      Promise.reject(new Error('disk full')),
    );
    fireEvent.press(screen.getByTestId('mbsx-consent-accept'));
    expect(
      (await screen.findByTestId('mbsx-consent-error')).props.children,
    ).toBe('disk full');
    expect(onAccepted).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('mbsx-consent-accept'));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(consent.acceptTexts).toHaveBeenCalledTimes(2);
    expect(consent.acceptTexts).toHaveBeenLastCalledWith(mockTexts);
  });

  it('offers no consent with nothing fetched, until a retry fetches the texts', async () => {
    const consent = jest.requireMock('../../services/basicswap/consent');
    mockFetched = null;
    const screen = renderScreen(jest.fn());
    expect(screen.getByTestId('mbsx-consent-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('mbsx-consent-accept')).toBeNull();

    consent.consentDue.mockImplementationOnce(() => {
      mockFetched = mockTexts;
      return Promise.resolve(true);
    });
    fireEvent.press(screen.getByTestId('mbsx-consent-retry'));
    expect(await screen.findByTestId('mbsx-consent-accept')).toBeTruthy();
    expect(consent.consentDue).toHaveBeenCalledWith(true);
  });

  it('goes on at once when a retry finds the accepted texts unchanged', async () => {
    const consent = jest.requireMock('../../services/basicswap/consent');
    mockFetched = null;
    const onAccepted = jest.fn();
    const screen = renderScreen(onAccepted);
    consent.consentDue.mockImplementationOnce(() => Promise.resolve(false));
    fireEvent.press(screen.getByTestId('mbsx-consent-retry'));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(consent.acceptTexts).not.toHaveBeenCalled();
  });

  it('marks the documents changed since they were accepted, with their changes', async () => {
    mockAccepted = {...mockTexts, terms: '# Terms\n\nYou may swap anywhere.\n'};
    mockFetched = {
      ...mockTexts,
      terms: '# Terms\n\nYou may swap where it is legal.\n',
    };
    const screen = renderScreen(jest.fn());
    expect(
      await screen.findByTestId('mbsx-consent-updated-terms'),
    ).toBeTruthy();
    expect(screen.queryByTestId('mbsx-consent-updated-privacy')).toBeNull();
    expect(screen.getByText(/changed since you accepted them/)).toBeTruthy();

    fireEvent.press(screen.getByTestId('mbsx-consent-terms'));
    const diff = await screen.findByTestId('mbsx-legal-diff-terms');
    expect(within(diff).getByText('anywhere.')).toBeTruthy();
    expect(within(diff).getByText('where it is legal.')).toBeTruthy();
    expect(screen.getByTestId('mbsx-legal-text-terms')).toBeTruthy();
  });
});
