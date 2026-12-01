import React from 'react';
import {InputAccessoryView, Keyboard, Platform, View} from 'react-native';
import {fireEvent, render, within} from '@testing-library/react-native';

import SwapTextInput from './SwapTextInput';

const form = (showReceive = true, amount = '') => (
  <View>
    <SwapTextInput testID="send" keyboardType="decimal-pad" value={amount} />
    {showReceive ? (
      <SwapTextInput testID="receive" keyboardType="decimal-pad" />
    ) : null}
  </View>
);

afterEach(() => jest.restoreAllMocks());

it('pairs each numeric field with one accessory and either control dismisses the keyboard', () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  const view = render(form());
  const accessories = view.UNSAFE_getAllByType(InputAccessoryView);
  expect(accessories).toHaveLength(2);
  const sendId = view.getByTestId('send').props.inputAccessoryViewID;
  const receiveId = view.getByTestId('receive').props.inputAccessoryViewID;
  expect(sendId).not.toBe(receiveId);
  for (const id of [sendId, receiveId]) {
    const matches = accessories.filter(
      accessory => accessory.props.nativeID === id,
    );
    expect(matches).toHaveLength(1);
    fireEvent.press(
      within(matches[0]).getByRole('button', {name: 'Hide keyboard'}),
    );
  }
  expect(dismiss).toHaveBeenCalledTimes(2);
});

it('retains its binding while editing and supplies a new binding for a remounted field', () => {
  const view = render(form());
  const sendId = view.getByTestId('send').props.inputAccessoryViewID;
  const receiveId = view.getByTestId('receive').props.inputAccessoryViewID;
  view.rerender(form(true, '1.25'));
  expect(view.getByTestId('send').props.inputAccessoryViewID).toBe(sendId);
  expect(view.getByTestId('receive').props.inputAccessoryViewID).toBe(
    receiveId,
  );
  view.rerender(form(false));
  expect(view.UNSAFE_getAllByType(InputAccessoryView)).toHaveLength(1);
  view.rerender(form());
  const nextReceiveId = view.getByTestId('receive').props.inputAccessoryViewID;
  expect(nextReceiveId).not.toBe(receiveId);
  expect(view.getByTestId('send').props.inputAccessoryViewID).toBe(sendId);
  expect(
    view
      .UNSAFE_getAllByType(InputAccessoryView)
      .map(accessory => accessory.props.nativeID),
  ).toEqual([sendId, nextReceiveId]);
});

it('preserves the Android keyboard action without attaching iOS accessory views', () => {
  const os = jest.replaceProperty(Platform, 'OS', 'android');
  try {
    const view = render(
      <SwapTextInput
        testID="send"
        keyboardType="decimal-pad"
        returnKeyType="done"
      />,
    );
    expect(view.getByTestId('send').props.returnKeyType).toBe('done');
    expect(view.getByTestId('send').props.inputAccessoryViewID).toBeUndefined();
    expect(view.UNSAFE_queryAllByType(InputAccessoryView)).toHaveLength(0);
    view.unmount();
  } finally {
    os.restore();
  }
});
