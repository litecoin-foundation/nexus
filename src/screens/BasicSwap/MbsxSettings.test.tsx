import React from 'react';
import {Alert} from 'react-native';
import {act, fireEvent, render, waitFor} from '@testing-library/react-native';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';

import {ScreenSizeContext} from '../../context/screenSize';
import settingsReducer from '../../reducers/settings';
import mbsxReducer from '../../reducers/basicswap';
import MbsxSettings from './MbsxSettings';
import {
  addCaCert,
  applyConfig,
  coinsInUse,
  defaultConfig,
  getInfo,
  readConfig,
} from '../../services/basicswap';

jest.mock('@notifee/react-native', () => ({}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

type Removal = {preventDefault: () => void; data: {action: {type: string}}};
const listeners: Record<string, (event?: Removal) => void> = {};
const mockNavigate = jest.fn();
const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    addListener: (event: string, listener: (event?: Removal) => void) => {
      listeners[event] = listener;
      return () => {};
    },
    navigate: mockNavigate,
    dispatch: mockDispatch,
  }),
}));

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/tmp',
}));

jest.mock('../../services/basicswap/network', () => ({getNetwork: () => 'regtest'}));
jest.mock('react-native-nitro-bsx', () => ({readLog: jest.fn()}));

jest.mock('../../services/basicswap', () => ({
  isCompiled: () => true,
  addCaCert: jest.fn(),
  applyConfig: jest.fn(config => Promise.resolve(config)),
  coinsInUse: jest.fn(() => new Map()),
  defaultConfig: jest.fn(),
  electrumUrlError: jest.requireActual('../../services/basicswap/config').electrumUrlError,
  coinServers: jest.requireActual('../../services/basicswap/config').coinServers,
  serverList: jest.requireActual('../../services/basicswap/config').serverList,
  serverUrlError: jest.requireActual('../../services/basicswap/config').serverUrlError,
  getInfo: jest.fn(() => null),
  isRunning: () => true,
  listCaCerts: jest.fn(() => []),
  readConfig: jest.fn(),
  removeCaCert: jest.fn(),
  rescanDeposits: jest.fn(),
  stopDepositScan: jest.fn(),
  requestSwapRecovery: jest.fn(),
  restoreBirthday: jest.fn(() => Promise.resolve('2026-11-18')),
  writeConfig: jest.fn(),
}));

jest.mock('../../components/BasicSwap/useKeyboardHeight', () => ({useKeyboardHeight: () => 0}));

const screenSize = {
  width: 375,
  height: 812,
  isDeviceRotated: false,
  testDeviceHeaderHeight: 103,
};

const makeStore = () =>
  configureStore({
    reducer: {
      mbsx: mbsxReducer,
      settings: settingsReducer,
    },
  });

const renderSettings = (store = makeStore()) => {
  return render(
    <Provider store={store}>
      <ScreenSizeContext.Provider value={screenSize}>
        <MbsxSettings />
      </ScreenSizeContext.Provider>
    </Provider>,
  );
};

const stored = (electrumx: object[]) => ({
  chain: 'regtest',
  debug: false,
  bridge_host: 'wss://glue:1',
  bridge_pubkey: `02${'ab'.repeat(32)}`,
  coins: {btc: {enabled: true, electrumx}},
});

describe('MbsxSettings servers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([{url: 'tcp://a:1'}])),
    );
  });

  it('keeps market pricing in Advanced and remembers the selection', async () => {
    const store = makeStore();
    const view = renderSettings(store);
    const advanced = await view.findByText('Advanced');
    expect(view.queryByTestId('mbsx-fix-rate')).toBeNull();
    fireEvent.press(advanced);
    expect(view.getByText('Max slippage')).toBeTruthy();
    fireEvent(view.getByTestId('mbsx-fix-rate'), 'valueChange', false);
    expect(store.getState().settings.swapMarketRate).toBe(false);
    view.unmount();
    const reopened = renderSettings(store);
    fireEvent.press(await reopened.findByText('Advanced'));
    expect(reopened.getByTestId('mbsx-fix-rate').props.value).toBe(false);
    expect(reopened.queryByText('Max slippage')).toBeNull();
  });

  it('sums up the servers of each coin and opens its list', async () => {
    (getInfo as jest.Mock).mockReturnValue({
      coins: {
        BTC: {
          electrum_servers: [
            {url: 'tcp://a:1', state: 'active', live: true, error: ''},
            {url: 'tcp://b:2', state: 'cooldown', live: false, error: ''},
          ],
        },
      },
    });
    (readConfig as jest.Mock).mockImplementation(() => {
      const config = stored([
        {url: 'tcp://a:1'},
        {url: 'tcp://b:2'},
        {url: 'tcp://c:3', disabled: true},
      ]);
      return Promise.resolve({
        ...config,
        coins: {
          ...config.coins,
          ltc: {
            enabled: true,
            electrumx: [{url: 'tcp://ltc:1'}],
            wallet: {type: 'host'},
          },
        },
        max_electrum_servers: 1,
      });
    });
    const {getByTestId, getAllByText, queryByText} = renderSettings();
    await waitFor(() =>
      expect(getByTestId('mbsx-servers-summary-btc')).toHaveTextContent(
        '1 connected · 2 enabled · keeps 1',
      ),
    );
    expect(getAllByText('LTC')).toHaveLength(1);
    expect(getByTestId('mbsx-servers-ltc')).toBeTruthy();
    expect(queryByText('Always on')).toBeNull();
    expect(queryByText('Tor')).toBeNull();
    fireEvent.press(getByTestId('mbsx-servers-btc'));
    expect(mockNavigate).toHaveBeenCalledWith('ElectrumServers', {
      coin: 'btc',
    });
    (getInfo as jest.Mock).mockReturnValue(null);
  });

  it('keeps Save below the scrolling settings before and after edits', async () => {
    const view = renderSettings();
    const save = await view.findByTestId('mbsx-settings-save');
    const footer = view.getByTestId('mbsx-footer');
    expect(footer).toContainElement(save);
    expect(view.getByTestId('mbsx-fields')).not.toContainElement(footer);
    fireEvent.press(view.getByText('Advanced'));
    fireEvent.changeText(view.getByTestId('mbsx-max-electrum-servers'), '3');
    expect(footer).toContainElement(view.getByTestId('mbsx-settings-save'));
    expect(footer).toHaveTextContent('Save and Restart');
    expect(footer).not.toHaveTextContent('Restore Defaults');
  });

  it('saves the servers kept connected, and refuses fewer than one', async () => {
    const {getByTestId, getByText} = renderSettings();
    fireEvent.press(await waitFor(() => getByText('Advanced')));
    fireEvent.changeText(getByTestId('mbsx-max-electrum-servers'), '0');
    fireEvent.press(getByTestId('mbsx-settings-save'));
    await waitFor(() =>
      expect(getByTestId('mbsx-settings-error')).toHaveTextContent(
        'Servers kept connected must be a whole number, at least 1',
      ),
    );
    expect(applyConfig).not.toHaveBeenCalled();

    fireEvent.changeText(getByTestId('mbsx-max-electrum-servers'), '3');
    fireEvent.press(getByTestId('mbsx-settings-save'));
    await waitFor(() => expect(applyConfig).toHaveBeenCalled());
    expect(
      (applyConfig as jest.Mock).mock.calls[0][0].max_electrum_servers,
    ).toBe(3);
  });

  it('asks before saving over settings changed elsewhere', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const {getByTestId, getByText} = renderSettings();
    fireEvent.press(await waitFor(() => getByText('Advanced')));
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([{url: 'tcp://a:1', disabled: true}])),
    );
    fireEvent.changeText(getByTestId('mbsx-max-electrum-servers'), '3');

    fireEvent.press(getByTestId('mbsx-settings-save'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls[0][1]).toContain('changed outside this screen');
    expect(applyConfig).not.toHaveBeenCalled();
  });

  it('reloads settings changed elsewhere when it comes back into view', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const {getByTestId, getByText} = renderSettings();
    await waitFor(() =>
      expect(getByTestId('mbsx-servers-summary-btc')).toHaveTextContent(
        '0 connected · 1 enabled',
      ),
    );
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([{url: 'tcp://a:1', disabled: true}])),
    );

    await act(async () => listeners.focus());
    await waitFor(() =>
      expect(getByTestId('mbsx-servers-summary-btc')).toHaveTextContent(
        '0 connected · 0 enabled · no enabled server',
      ),
    );
    expect(alert).not.toHaveBeenCalled();

    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([{url: 'tcp://a:1'}])),
    );
    fireEvent.press(getByText('Advanced'));
    fireEvent.changeText(getByTestId('mbsx-max-electrum-servers'), '3');
    await act(async () => listeners.focus());
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls[0][0]).toBe('Settings Changed');
  });

  it("drops the swap server's pin when its host changes, and takes it back on return", async () => {
    const pin = 'cd'.repeat(32);
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve({
        ...stored([{url: 'tcp://a:1'}]),
        bridge_cert_sha256: pin,
      }),
    );
    const store = makeStore();
    const {getByTestId, getByText} = renderSettings(store);
    fireEvent.press(await waitFor(() => getByText('Advanced')));
    const pinNow = () =>
      store.getState().mbsx.settingsDraft?.bridge_cert_sha256;
    fireEvent.changeText(getByTestId('mbsx-bridge-host'), 'wss://other:1');
    expect(pinNow()).toBeUndefined();
    fireEvent.changeText(getByTestId('mbsx-bridge-host'), 'wss://glue:2');
    expect(pinNow()).toBe(pin);
  });

  it('keeps the full settings page open until unsaved edits are explicitly discarded', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const store = makeStore();
    try {
      const screen = renderSettings(store);
      fireEvent.press(await waitFor(() => screen.getByText('Advanced')));
      fireEvent.changeText(
        screen.getByTestId('mbsx-max-electrum-servers'),
        '3',
      );
      const event = {
        preventDefault: jest.fn(),
        data: {action: {type: 'GO_BACK'}},
      };
      act(() => listeners.beforeRemove(event));
      expect(event.preventDefault).toHaveBeenCalled();
      const choices = alert.mock.lastCall![2]!;
      expect(
        choices.find(choice => choice.text === 'Keep Editing')?.style,
      ).toBe('cancel');
      expect(mockDispatch).not.toHaveBeenCalled();
      expect(store.getState().mbsx.settingsDraft?.max_electrum_servers).toBe(3);
      await act(async () =>
        choices.find(choice => choice.text === 'Discard')!.onPress!(),
      );
      expect(mockDispatch).toHaveBeenCalledWith(event.data.action);
      expect(
        store.getState().mbsx.settingsDraft?.max_electrum_servers,
      ).toBeUndefined();
    } finally {
      alert.mockRestore();
    }
  });

  it('keeps unsaved edits when the section is opened again', async () => {
    const alert = jest.spyOn(Alert, 'alert');
    const store = makeStore();
    const first = renderSettings(store);
    fireEvent.press(await waitFor(() => first.getByText('Advanced')));
    fireEvent.changeText(first.getByTestId('mbsx-max-electrum-servers'), '3');
    first.unmount();

    const again = renderSettings(store);
    fireEvent.press(await waitFor(() => again.getByText('Advanced')));
    await waitFor(() => expect(readConfig).toHaveBeenCalledTimes(2));
    expect(again.getByTestId('mbsx-max-electrum-servers').props.value).toBe(
      '3',
    );
    expect(alert).not.toHaveBeenCalled();
  });

  it('leaves a failed restart for the starting screen to offer a retry', async () => {
    (applyConfig as jest.Mock).mockRejectedValueOnce(new Error('no core'));
    const store = makeStore();
    const {getByTestId, getByText} = renderSettings(store);
    fireEvent.press(await waitFor(() => getByText('Advanced')));
    fireEvent.changeText(getByTestId('mbsx-max-electrum-servers'), '3');
    fireEvent.press(getByTestId('mbsx-settings-save'));
    await waitFor(() => expect(store.getState().mbsx.error).toBe('no core'));
    expect(getByTestId('mbsx-settings-error')).toHaveTextContent(
      'Saved, but the restart failed: no core',
    );
  });

  it('lists every certificate, and adds one for a server', async () => {
    const {listCaCerts} = jest.requireMock('../../services/basicswap');
    (listCaCerts as jest.Mock).mockReturnValue([
      {id: 1n, label: 'everyone', host: '', port: 0},
      {id: 2n, label: 'glue', host: 'glue.example', port: 9002},
    ]);
    const {getByTestId, getByText} = renderSettings();
    fireEvent.press(await waitFor(() => getByText('Advanced')));
    expect(getByText('Every Server')).toBeTruthy();
    expect(getByText('glue.example:9002')).toBeTruthy();

    fireEvent.changeText(getByTestId('mbsx-cert-label'), 'mine');
    fireEvent.changeText(getByTestId('mbsx-cert-host'), 'glue.example');
    fireEvent.changeText(getByTestId('mbsx-cert-port'), '9002');
    fireEvent.changeText(getByTestId('mbsx-cert-pem'), 'PEM');
    fireEvent.press(getByTestId('mbsx-add-cert'));
    expect(addCaCert).toHaveBeenCalledWith('mine', 'glue.example', 9002, 'PEM');
  });
});

describe('MbsxSettings pay-in rescans', () => {
  it("rescans Monero pay-ins from the seed's birthday", async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve({
        ...stored([]),
        coins: {xmr: {enabled: true, monerod: [{url: 'http://m:1'}]}},
      }),
    );
    const {findByTestId} = renderSettings();
    fireEvent.press(await findByTestId('mbsx-rescan-deposits-xmr'));
    await findByTestId('mbsx-rescan-started-xmr');
    expect(adapter.rescanDeposits).toHaveBeenCalledWith('XMR', '2026-11-18');
  });

  it('stops a Monero scan and scans again from the height it reached', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    (adapter.rescanDeposits as jest.Mock).mockClear();
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve({
        ...stored([]),
        coins: {xmr: {enabled: true, monerod: [{url: 'http://m:1'}]}},
      }),
    );
    (adapter.getInfo as jest.Mock).mockReturnValue({
      connected: true,
      coins: {
        XMR: {
          chain_height: 3300000,
          bridge_supported: true,
          deposit_scan: {state: 'scanning', from_height: 3100000},
        },
      },
    });
    try {
      const {findByTestId, queryByTestId} = renderSettings();
      const stop = await findByTestId('mbsx-stop-scan-xmr');
      expect(queryByTestId('mbsx-scan-from-height-xmr')).toBeNull();
      (adapter.getInfo as jest.Mock).mockReturnValue({
        connected: true,
        coins: {
          XMR: {
            chain_height: 3300000,
            bridge_supported: true,
            deposit_scan_stopped_at: 3150000,
          },
        },
      });
      fireEvent.press(stop);
      expect(adapter.stopDepositScan).toHaveBeenCalledWith('XMR');
      expect((await findByTestId('mbsx-scan-stopped-xmr')).props.children).toBe(
        'Stopped at height 3150000',
      );
      expect(queryByTestId('mbsx-stop-scan-xmr')).toBeNull();
      expect((await findByTestId('mbsx-scan-height-xmr')).props.value).toBe(
        '3150000',
      );
      fireEvent.press(await findByTestId('mbsx-scan-from-height-xmr'));
      expect(adapter.rescanDeposits).toHaveBeenCalledWith(
        'XMR',
        undefined,
        3150000,
      );
      fireEvent.changeText(await findByTestId('mbsx-scan-height-xmr'), '12a');
      fireEvent.press(await findByTestId('mbsx-scan-from-height-xmr'));
      expect((await findByTestId('mbsx-coin-error-xmr')).props.children).toBe(
        'Enter a block height',
      );
      expect(adapter.rescanDeposits).toHaveBeenCalledTimes(1);
    } finally {
      (adapter.getInfo as jest.Mock).mockReturnValue(null);
    }
  });
});

describe('MbsxSettings legal pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([])),
    );
  });

  it('opens the terms, the privacy policy and the disclaimer', async () => {
    const {findByTestId} = renderSettings();
    fireEvent.press(await findByTestId('mbsx-settings-terms'));
    expect(mockNavigate).toHaveBeenCalledWith('MbsxTerms');
    fireEvent.press(await findByTestId('mbsx-settings-privacy'));
    expect(mockNavigate).toHaveBeenCalledWith('MbsxPrivacy');
    fireEvent.press(await findByTestId('mbsx-settings-disclaimer'));
    expect(mockNavigate).toHaveBeenCalledWith('MbsxDisclaimer');
  });
});

describe('MbsxSettings swap recovery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([{url: 'tcp://a:1'}])),
    );
  });

  it("asks the swap server for the seed's open swaps", async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const {findByTestId, queryByTestId} = renderSettings();
    fireEvent.press(await findByTestId('mbsx-recover-swaps'));
    await findByTestId('mbsx-recover-swaps-started');
    expect(adapter.requestSwapRecovery).toHaveBeenCalledTimes(1);
    expect(queryByTestId('mbsx-recover-swaps-error')).toBeNull();
  });

  it('shows why the server could not be asked', async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    (adapter.requestSwapRecovery as jest.Mock).mockImplementation(() => {
      throw new Error('The server does not support swap recovery');
    });
    const {findByTestId, queryByTestId} = renderSettings();
    fireEvent.press(await findByTestId('mbsx-recover-swaps'));
    const error = await findByTestId('mbsx-recover-swaps-error');
    expect(error.props.children).toBe(
      'The server does not support swap recovery',
    );
    expect(queryByTestId('mbsx-recover-swaps-started')).toBeNull();
  });
});

describe('MbsxSettings coins in use', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([{url: 'tcp://a:1'}])),
    );
  });

  it('allows disabling a free coin once startup finishes with settings open', async () => {
    (coinsInUse as jest.Mock).mockReturnValue(null);
    const {findByTestId, getByTestId, queryByTestId} = renderSettings();
    const toggle = await findByTestId('mbsx-coin-enabled-btc');
    fireEvent(toggle, 'valueChange', false);
    expect(getByTestId('mbsx-coin-error-btc')).toHaveTextContent(
      'Cannot check for swaps and pay-ins in progress',
    );
    expect(toggle).toHaveProp('value', true);

    (coinsInUse as jest.Mock).mockReturnValue(new Map());
    fireEvent(getByTestId('mbsx-coin-enabled-btc'), 'valueChange', false);
    expect(getByTestId('mbsx-coin-enabled-btc')).toHaveProp('value', false);
    expect(queryByTestId('mbsx-coin-error-btc')).toBeNull();
  });

  it('keeps a coin with a pay-in on through Restore Defaults', async () => {
    (coinsInUse as jest.Mock).mockReturnValue(new Map([['BTC', 'pay-in']]));
    (defaultConfig as jest.Mock).mockReturnValue({
      ...stored([{url: 'tcp://d:4'}]),
      coins: {btc: {enabled: false, electrumx: [{url: 'tcp://d:4'}]}},
    });
    const {getByTestId, getByText} = renderSettings();
    fireEvent.press(await waitFor(() => getByText('Restore Defaults')));
    expect(getByTestId('mbsx-coin-enabled-btc')).toHaveProp('value', true);

    (coinsInUse as jest.Mock).mockReturnValue(new Map());
    fireEvent.press(getByText('Restore Defaults'));
    expect(getByTestId('mbsx-coin-enabled-btc')).toHaveProp('value', false);
  });

  const refusedSave = async (inUseAtSave: Map<string, string> | null) => {
    (coinsInUse as jest.Mock).mockReturnValue(new Map());
    const view = renderSettings();
    fireEvent(
      await waitFor(() => view.getByTestId('mbsx-coin-enabled-btc')),
      'valueChange',
      false,
    );
    (coinsInUse as jest.Mock).mockReturnValue(inUseAtSave);
    fireEvent.press(view.getByTestId('mbsx-settings-save'));
    await waitFor(() => view.getByTestId('mbsx-coin-error-btc'));
    expect(applyConfig).not.toHaveBeenCalled();
    const text = view.getByTestId('mbsx-coin-error-btc').props.children;
    view.unmount();
    return text;
  };

  it('refuses to save a coin turned off once a swap needs it', async () => {
    expect(await refusedSave(new Map([['BTC', 'swap']]))).toBe(
      'BTC has a swap in progress',
    );
    expect(await refusedSave(null)).toBe(
      'Cannot check for swaps and pay-ins in progress',
    );
  });
});

describe('MbsxSettings auto remove', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (readConfig as jest.Mock).mockImplementation(() =>
      Promise.resolve(stored([{url: 'tcp://a:1'}])),
    );
  });

  it('is on at 30 days, refuses fewer than 2 and saves the days', async () => {
    const {getByTestId} = renderSettings();
    const toggle = await waitFor(() => getByTestId('mbsx-auto-remove'));
    expect(toggle.props.value).toBe(true);
    expect(getByTestId('mbsx-auto-remove-days').props.placeholder).toBe('30');

    fireEvent.changeText(getByTestId('mbsx-auto-remove-days'), '1');
    fireEvent.press(getByTestId('mbsx-settings-save'));
    await waitFor(() =>
      expect(getByTestId('mbsx-settings-error')).toHaveTextContent(
        'Remove after must be a whole number of days, at least 2',
      ),
    );
    expect(applyConfig).not.toHaveBeenCalled();

    fireEvent.changeText(getByTestId('mbsx-auto-remove-days'), '2');
    fireEvent.press(getByTestId('mbsx-settings-save'));
    await waitFor(() => expect(applyConfig).toHaveBeenCalled());
    expect((applyConfig as jest.Mock).mock.calls[0][0].auto_remove_days).toBe(
      2,
    );
  });

  it('turned off hides the days and saves it off', async () => {
    const {getByTestId, queryByTestId} = renderSettings();
    fireEvent(
      await waitFor(() => getByTestId('mbsx-auto-remove')),
      'valueChange',
      false,
    );
    expect(queryByTestId('mbsx-auto-remove-days')).toBeNull();
    fireEvent.press(getByTestId('mbsx-settings-save'));
    await waitFor(() => expect(applyConfig).toHaveBeenCalled());
    expect((applyConfig as jest.Mock).mock.calls[0][0].auto_remove).toBe(false);
  });
});
