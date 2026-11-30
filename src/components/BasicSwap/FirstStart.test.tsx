import React from 'react';
import {fireEvent, render, waitFor} from '@testing-library/react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import FirstStart from './FirstStart';

jest.mock('../../services/basicswap', () => ({
  firstStartCoins: jest.fn(() =>
    Promise.resolve([
      {coin: 'ltc', enabled: true, host: true},
      {coin: 'btc', enabled: true, host: false},
      {coin: 'xmr', enabled: false, host: false},
    ]),
  ),
  saveFirstStart: jest.fn(() => Promise.resolve()),
}));

const screenSize = {width: 400, height: 800};

const renderScreen = (recovered: boolean, onDone: () => void) =>
  render(
    <ScreenSizeContext.Provider value={screenSize as any}>
      <FirstStart recovered={recovered} onDone={onDone} />
    </ScreenSizeContext.Provider>,
  );

describe('FirstStart', () => {
  it("defaults recovery to the seed's, and saves the coins and choice set", async () => {
    const adapter = jest.requireMock('../../services/basicswap');
    const onDone = jest.fn();
    const shown = renderScreen(false, onDone);

    expect(await shown.findByTestId('mbsx-first-start-coin-xmr')).toHaveProp(
      'value',
      false,
    );
    expect(shown.getByTestId('mbsx-first-start-coin-btc')).toHaveProp(
      'value',
      true,
    );
    expect(shown.queryByTestId('mbsx-first-start-coin-ltc')).toBeNull();
    expect(shown.getByText('Always on')).toBeTruthy();
    expect(
      shown.getByText(
        /Without it, open swaps can lose their coins; Recover Swaps in Settings finds them later\.$/,
      ),
    ).toBeTruthy();
    expect(shown.getByTestId('mbsx-first-start-recover')).toHaveProp(
      'value',
      false,
    );

    fireEvent(
      shown.getByTestId('mbsx-first-start-coin-xmr'),
      'valueChange',
      true,
    );
    fireEvent(
      shown.getByTestId('mbsx-first-start-recover'),
      'valueChange',
      true,
    );
    fireEvent.press(shown.getByTestId('mbsx-first-start-continue'));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(adapter.saveFirstStart).toHaveBeenCalledWith(
      {ltc: true, btc: true, xmr: true},
      true,
    );
    shown.unmount();

    const restored = renderScreen(true, jest.fn());
    expect(await restored.findByTestId('mbsx-first-start-recover')).toHaveProp(
      'value',
      true,
    );
  });
});
