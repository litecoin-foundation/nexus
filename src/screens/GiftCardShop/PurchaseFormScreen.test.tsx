import React from 'react';
import {Keyboard} from 'react-native';
import {fireEvent, render, screen, within} from '@testing-library/react-native';

import PurchaseFormScreen from './PurchaseFormScreen';
import {ScreenSizeContext} from '../../context/screenSize';
import type {Brand} from '../../services/giftcards';

const mockSubmit = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: (key: string) => key}),
}));

jest.mock('../../components/GiftCardShop/hooks', () => ({
  GiftCardProvider: ({children}: {children: React.ReactNode}) => children,
  usePurchaseFlow: (brand: Brand) => {
    const [amount, setAmount] = require('react').useState(0);
    const limits = brand.digital_face_value_limits;
    const valid =
      amount > 0 &&
      (!limits || (amount >= limits.lower && amount <= limits.upper));
    return {
      amount,
      setAmount,
      currency: 'USD',
      validation: {valid, error: valid ? undefined : 'Invalid amount'},
      submit: mockSubmit,
      loading: false,
    };
  },
}));
jest.mock('../../services/giftcards', () => ({
  GiftCardClient: jest.fn(),
  formatCurrency: () => '$',
}));
jest.mock('../../components/GiftCardShop/brandIcons', () => ({
  bundledBrandIcon: () => undefined,
}));
jest.mock('../../components/Modals/TOSCheckModal', () => () => null);
jest.mock('../../components/ScreenHeader', () => ({
  __esModule: true,
  default: () => null,
  useScreenHeaderArrival: () => ({}),
  useScreenHeaderLayout: () => ({headerHeight: 80}),
}));
jest.mock('../../store/hooks', () => ({
  useAppDispatch: () => jest.fn(),
  useAppSelector: () => true,
}));
jest.mock('../../reducers/nexusshopaccount', () => ({}));
jest.mock('../../components/FoldedSkinView', () => ({
  SKIN_GRADIENT_COLORS: ['blue', 'black'],
  SKIN_GRADIENT_LOCATIONS: [0, 1],
}));
jest.mock('../../animations/useNewMainAnims', () => ({
  CARD_FOLD_RADIUS_RATIO: 0.037,
}));
jest.mock('../../components/GlassTxRows', () => ({
  SHEET_BACKGROUND: '#f7f7f7',
}));
jest.mock('react-native-linear-gradient', () => require('react-native').View);
jest.mock('react-native-svg', () => ({SvgXml: () => null}));
jest.mock(
  '../../components/TranslateText',
  () => (props: any) =>
    require('react').createElement(
      require('react-native').Text,
      {},
      props.textValue ?? props.textKey,
    ),
);

beforeEach(() => {
  jest.spyOn(Keyboard, 'addListener').mockReturnValue({
    remove: jest.fn(),
  } as unknown as ReturnType<typeof Keyboard.addListener>);
  mockSubmit.mockClear();
});

afterEach(() => jest.restoreAllMocks());

it('keeps the segmented amounts selectable and the purchase button gated by the amount on a small screen', () => {
  render(
    <ScreenSizeContext.Provider
      value={{
        width: 375,
        height: 667,
        isDeviceRotated: false,
        testDeviceHeaderHeight: 80,
      }}>
      <PurchaseFormScreen
        navigation={{navigate: jest.fn()}}
        route={{
          params: {
            brand: {
              slug: 'test',
              name: 'Test brand',
              currency: 'USD',
              denominations: ['10', '25', '50'],
            },
          },
        }}
      />
    </ScreenSizeContext.Provider>,
  );

  const header = within(screen.getByTestId('gift-card-purchase-header'));
  const summary = within(header.getByTestId('gift-card-purchase-summary'));
  const selector = within(
    header.getByTestId('gift-card-denomination-selector'),
  );
  const continueButton = () =>
    screen.getByRole('button', {name: 'continue_purchase'});
  expect(summary.getByText('amount')).toBeOnTheScreen();
  expect(summary.queryByTestId('gift-card-amount-input')).toBeNull();
  expect(continueButton()).toBeDisabled();
  fireEvent.press(selector.getByText('$25'));
  expect(summary.getByText('25')).toBeOnTheScreen();
  expect(screen.getByRole('button', {selected: true})).toHaveTextContent('$25');
  expect(continueButton()).toBeEnabled();
  fireEvent.press(screen.getByText('$50'));
  expect(screen.getByRole('button', {selected: true})).toHaveTextContent('$50');
  fireEvent.press(continueButton());
  expect(mockSubmit).toHaveBeenCalledTimes(1);
});

it('keeps the custom amount directly editable and in sync with presets and validation', () => {
  render(
    <ScreenSizeContext.Provider
      value={{
        width: 375,
        height: 667,
        isDeviceRotated: false,
        testDeviceHeaderHeight: 80,
      }}>
      <PurchaseFormScreen
        navigation={{navigate: jest.fn()}}
        route={{
          params: {
            brand: {
              slug: 'variable-test',
              name: 'Test brand',
              currency: 'USD',
              digital_face_value_limits: {lower: 25, upper: 250, minor_unit: 2},
              terms: 'Full redemption terms',
            },
          },
        }}
      />
    </ScreenSizeContext.Provider>,
  );
  const header = within(screen.getByTestId('gift-card-purchase-header'));
  const summary = within(header.getByTestId('gift-card-purchase-summary'));
  const details = within(screen.getByTestId('gift-card-purchase-details'));
  const input = () => summary.getByTestId('gift-card-amount-input');
  const continueButton = () =>
    screen.getByRole('button', {name: 'continue_purchase'});
  expect(summary.getByText('enter_amount')).toBeOnTheScreen();
  expect(input()).toHaveProp('accessibilityLabel', 'enter_amount (USD)');
  const field = () => summary.getByTestId('gift-card-amount-field');
  expect(field()).toHaveStyle({backgroundColor: 'rgba(255,255,255,0.12)'});
  fireEvent(input(), 'focus');
  expect(field()).toHaveStyle({borderColor: 'rgba(255,255,255,0.9)'});
  fireEvent(input(), 'blur');
  expect(field()).toHaveStyle({borderColor: 'rgba(238,235,235,0.45)'});
  expect(input()).toHaveDisplayValue('');
  expect(continueButton()).toBeDisabled();
  expect(details.getByText('Full redemption terms')).toBeOnTheScreen();
  expect(header.queryByText('Full redemption terms')).toBeNull();
  fireEvent.press(header.getByText('$150'));
  expect(input()).toHaveDisplayValue('150');
  expect(screen.getByRole('button', {selected: true})).toHaveTextContent(
    '$150',
  );
  fireEvent.changeText(input(), '99,999');
  expect(input()).toHaveDisplayValue('99.99');
  expect(screen.queryByRole('button', {selected: true})).toBeNull();
  expect(continueButton()).toBeEnabled();
  fireEvent.changeText(input(), '251');
  expect(continueButton()).toBeDisabled();
  expect(screen.getByText('Invalid amount')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('$25'));
  expect(input()).toHaveDisplayValue('25');
  expect(continueButton()).toBeEnabled();
});
