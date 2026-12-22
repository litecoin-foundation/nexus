import React from 'react';
import {Platform} from 'react-native';
import {fireEvent, render} from '@testing-library/react-native';
import {Canvas, matchFont, Text as SkiaText, useFont} from 'react-native-skia';

import Send from './Send';
import AmountPicker from '../Buttons/AmountPicker';

const mockDispatch = jest.fn();
const mockState = {
  input: {
    amount: '',
    fiatAmount: '',
    convert: {regularAmount: '', privateAmount: ''},
  },
  balance: {regularConfirmedBalance: 0, privateConfirmedBalance: 0},
  info: {},
  settings: {currencySymbol: '$'},
};
jest.mock('../../store/hooks', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: typeof mockState) => unknown) =>
    selector(mockState),
}));
jest.mock('../../reducers/settings', () => ({
  subunitSymbolSelector: () => 'Ł',
  satsToSubunitSelector: () => Number,
  subunitToSatsSelector: () => Number,
  litecoinToSubunitSelector: () => Number,
}));
jest.mock('../../fonts/Satoshi-Variable.ttf', () => 42);
jest.mock('react-native-skia', () => ({
  Canvas: jest.fn(({children}) => children),
  Text: 'SkiaText',
  matchFont: jest.fn(() => 'system'),
  useFont: jest.fn(() => 'bundled'),
}));
jest.mock('react-native-reanimated', () => ({
  ...require('react-native-reanimated/mock'),
  useSharedValue: (value: unknown) => require('react').useRef({value}).current,
}));
jest.mock('@react-navigation/native', () => ({useNavigation: () => ({})}));
jest.mock('@react-native-clipboard/clipboard', () => ({}));
jest.mock('../../utils/bip21', () => ({}));
jest.mock('../../utils/validate', () => ({}));
jest.mock('../../utils/tor', () => ({}));
jest.mock('../Modals/PlasmaModal', () => () => null);
jest.mock('../Modals/SelectCoinsModalContent', () => () => null);
jest.mock('../Numpad/BuyPad', () => () => null);
jest.mock('../InputField', () => () => null);
jest.mock('../AddressField', () => () => null);
jest.mock(
  '../TranslateText',
  () =>
    ({textKey, textValue}: {textKey?: string; textValue?: string}) =>
      require('react').createElement(
        require('react-native').Text,
        {},
        textKey ?? textValue,
      ),
);

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

it('mounts Convert on its first tap and keeps both forms and the amount recording during toggles', () => {
  const props = {
    route: {},
    navigation: {},
    containerHeight: 510,
  } as React.ComponentProps<typeof Send>;
  const view = render(<Send {...props} />);
  expect(view.queryByTestId('convert-direction')).toBeNull();
  expect(useFont).toHaveBeenCalledWith(null, 12);
  expect(matchFont).toHaveBeenCalledTimes(1);
  const renders = jest.mocked(Canvas).mock.calls.length;
  fireEvent.press(view.getByText('convert'));
  const direction = view.getByTestId('convert-direction');
  fireEvent.press(view.getByText('send'));
  fireEvent.press(view.getByText('convert'));
  expect(view.getByTestId('convert-direction')).toBe(direction);
  expect(mockDispatch).not.toHaveBeenCalled();
  expect(Canvas).toHaveBeenCalledTimes(renders);
  expect(matchFont).toHaveBeenCalledTimes(1);
});

it('uses the bundled Android font and updates amounts without matching a system font', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const props = {
    amount: '',
    fiatAmount: '',
    active: true,
    handlePress: jest.fn(),
    handleToggle: jest.fn(),
    setMax: jest.fn(),
  };
  const view = render(<AmountPicker {...props} />);
  expect(useFont).toHaveBeenCalledWith(42, 12);
  const texts = () =>
    view.UNSAFE_getAllByType(SkiaText).map(line => line.props.text);
  expect(texts()).toEqual(['0.00Ł', '$0.00']);
  fireEvent.press(view.getByText('ALL'));
  expect(props.setMax).toHaveBeenCalledTimes(1);
  expect(texts()[0]).toBe('ALL');
  view.rerender(<AmountPicker {...props} amount="2" fiatAmount="10" />);
  expect(texts()).toEqual(['2Ł', '$10']);
  expect(matchFont).not.toHaveBeenCalled();
});
