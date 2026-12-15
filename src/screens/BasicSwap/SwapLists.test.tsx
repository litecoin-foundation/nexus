import React from 'react';
import {configureStore} from '@reduxjs/toolkit';
import {fireEvent, renderAsync} from '@testing-library/react-native';
import {Provider} from 'react-redux';

import mbsx, {setRunning} from '../../reducers/basicswap';
import {listDeposits, listRequests, listSwaps} from '../../services/basicswap';
import SwapList from './SwapList';
import RequestList from './RequestList';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: React.EffectCallback) =>
    require('react').useEffect(effect, [effect]),
}));
jest.mock('@react-native-clipboard/clipboard', () => ({setString: jest.fn()}));

jest.mock('../../services/basicswap', () => ({
  ENDED_DEPOSIT_STATES: new Set(['EXPIRED']),
  autoRemoveDays: () => null,
  getInfo: () => null,
  isTerminalState: (state: string) => state === 'COMPLETED',
  listDeposits: jest.fn(),
  listRequests: jest.fn(),
  listSwaps: jest.fn(),
  onMessage: () => ({remove: jest.fn()}),
  readConfig: async () => null,
  reservedBalance: async () => 100_000_000n,
  sortNewestFirst: (rows: unknown[]) => rows,
}));

const navigate = jest.fn();
const navigation = {navigate} as any;
const history = (
  <SwapList
    navigation={navigation}
    route={{key: 'history', name: 'SwapList'}}
  />
);
const requests = (
  <RequestList
    navigation={navigation}
    route={{key: 'requests', name: 'RequestList'}}
  />
);
const renderList = (element: React.ReactElement) => {
  const store = configureStore({reducer: {mbsx}});
  store.dispatch(setRunning(true));
  return renderAsync(<Provider store={store}>{element}</Provider>);
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(listSwaps).mockReturnValue([]);
  jest.mocked(listRequests).mockReturnValue([]);
  jest.mocked(listDeposits).mockReturnValue([]);
});

it.each([
  {name: 'History', list: history, message: 'Your swaps will appear here'},
  {
    name: 'Requests',
    list: requests,
    message: 'Your swap requests will appear here',
  },
])('shows only the empty message in $name', async ({list, message}) => {
  const screen = await renderList(list);

  expect(screen.getByText(message)).toBeTruthy();
  expect(screen.queryAllByRole('tab')).toHaveLength(0);
  expect(
    screen.queryByText(
      /New Swap|Remove Finished|Remove Expired|Reserved for swaps/,
    ),
  ).toBeNull();
});

it('keeps History filters available when the selected filter has no matches', async () => {
  jest.mocked(listSwaps).mockReturnValue([
    {
      id: 'active-swap',
      request_id: 'request',
      created_at: '2026-11-18T10:00:00',
      state: 'ACCEPTED',
      coin_from: 'LTC',
      coin_to: 'BTC',
      amount_from: '1',
      amount_to: '0.01',
      initiating: true,
      participating: false,
    },
  ]);
  const screen = await renderList(history);

  expect(screen.getByText('Swap in progress')).toBeTruthy();
  expect(screen.queryByText('New Swap')).toBeNull();
  fireEvent(screen.getByRole('tab', {name: 'Finished'}), 'accessibilityTap');
  expect(screen.getByText('No swaps match this filter')).toBeTruthy();
  fireEvent(screen.getByRole('tab', {name: 'All'}), 'accessibilityTap');
  expect(screen.getByText('Swap in progress')).toBeTruthy();
});

it('keeps ended pay-ins reachable when Requests has no active entries', async () => {
  jest.mocked(listDeposits).mockReturnValue([
    {
      deposit_id: 'expired',
      coin: 'BTC',
      coin_to: 'LTC',
      state: 'EXPIRED',
      address: 'deposit-address',
      amount_due: '0.01',
      received: '0',
      unconfirmed: '0',
      remaining: '0.01',
      payable: false,
      cancelled: false,
      refund_address: 'refund-address',
      refund_address_open: false,
      created_at: 1_763_462_400n,
      expire_at: 1_763_548_800n,
    },
  ]);
  const screen = await renderList(requests);

  expect(screen.queryByTestId('mbsx-payin-expired')).toBeNull();
  fireEvent(screen.getByRole('tab', {name: 'Pay-ins'}), 'accessibilityTap');
  fireEvent.press(screen.getByTestId('mbsx-payin-expired'));
  expect(navigate).toHaveBeenCalledWith('PayInDetail', {depositId: 'expired'});
});
