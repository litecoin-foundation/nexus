import React from 'react';
import {act, render} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import mbsxReducer from '../../reducers/basicswap';
import RecoveryCard, {useSwapRecovery} from './RecoveryCard';
import {getInfo} from '../../services/basicswap';

jest.mock('../../services/basicswap', () => ({
  getInfo: jest.fn(),
  onMessage: jest.fn(() => ({remove: jest.fn()})),
}));

const Listing: React.FC<{listed: number}> = ({listed}) => {
  const recovering = useSwapRecovery();
  return recovering === null ? null : (
    <RecoveryCard count={recovering} listed={listed} />
  );
};

const renderListing = (listed: number, running = true) => {
  const store = configureStore({reducer: {mbsx: mbsxReducer}});
  store.dispatch({type: 'mbsx/setRunning', payload: running});
  return render(
    <Provider store={store}>
      <Listing listed={listed} />
    </Provider>,
  );
};

const card = (screen: ReturnType<typeof render>) =>
  screen.queryByTestId('mbsx-swap-recovery');

describe('RecoveryCard', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('says what is still to come back', () => {
    (getInfo as jest.Mock).mockReturnValue({swap_recovery: {count: 0}});
    expect(
      renderListing(0).getByText('Recovering swaps from before the restore'),
    ).toBeTruthy();
    expect(
      renderListing(1).getByText('Recovering swaps from before the restore'),
    ).toBeTruthy();

    (getInfo as jest.Mock).mockReturnValue({swap_recovery: {count: 2}});
    expect(
      renderListing(0).getByText('Recovering swaps from before the restore'),
    ).toBeTruthy();
    expect(renderListing(1).getByText('Recovering 2 more swaps')).toBeTruthy();

    (getInfo as jest.Mock).mockReturnValue({swap_recovery: {count: 1}});
    expect(renderListing(3).getByText('Recovering 1 more swap')).toBeTruthy();
  });

  it('goes once the recovery is done, and shows nothing while stopped', () => {
    (getInfo as jest.Mock).mockReturnValue({swap_recovery: {count: 1}});
    const screen = renderListing(0);
    expect(card(screen)).toBeTruthy();

    (getInfo as jest.Mock).mockReturnValue({});
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(card(screen)).toBeNull();

    (getInfo as jest.Mock).mockReturnValue({swap_recovery: {count: 1}});
    expect(card(renderListing(0, false))).toBeNull();
  });
});
