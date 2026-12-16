import React from 'react';
import {StyleSheet, View} from 'react-native';
import {createStackNavigator} from '@react-navigation/stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import ScreenHeader, {
  ScreenHeaderCard,
  ScreenHeaderNavigationOptions,
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from '../components/ScreenHeader';
import ReviewSwap from '../screens/BasicSwap/ReviewSwap';
import AddressList from '../screens/BasicSwap/AddressList';
import CoinAddresses from '../screens/BasicSwap/CoinAddresses';
import MbsxSettings from '../screens/BasicSwap/MbsxSettings';
import ElectrumServers from '../screens/BasicSwap/ElectrumServers';
import ElectrumServer from '../screens/BasicSwap/ElectrumServer';
import CoinRateServices from '../screens/BasicSwap/CoinRateServices';
import MbsxDebug from '../screens/BasicSwap/MbsxDebug';
import {
  Disclaimer,
  PrivacyPolicy,
  TermsOfService,
} from '../components/BasicSwap/LegalPage';
import {colors} from '../theme/basicswap';
import type {NexusSwapStackParamList} from './types';

const Stack = createStackNavigator<NexusSwapStackParamList>();

const titles: Record<keyof NexusSwapStackParamList, string> = {
  ReviewSwap: 'Review swap',
  AddressList: 'Saved addresses',
  CoinAddresses: 'Addresses',
  MbsxSettings: 'Swap settings',
  ElectrumServers: 'Electrum servers',
  ElectrumServer: 'Electrum server',
  CoinRateServices: 'Coin rate services',
  MbsxTerms: 'Terms and Conditions',
  MbsxPrivacy: 'Privacy Policy',
  MbsxDisclaimer: 'Disclaimer',
  MbsxDebug: 'Swap diagnostics',
};

const SwapScreen = ({
  title,
  children,
}: React.PropsWithChildren<{title: string}>) => {
  const {rects, cardHeight, paddingHorizontal} = useScreenHeaderLayout();
  const fadeStyle = useScreenHeaderArrival();
  const {left, right} = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.screen,
        {paddingTop: cardHeight, paddingLeft: left, paddingRight: right},
      ]}>
      {children}
      <ScreenHeaderCard cardHeight={cardHeight} />
      <ScreenHeader
        rects={rects}
        paddingHorizontal={paddingHorizontal}
        titleValue={title}
        fadeStyle={fadeStyle}
      />
    </View>
  );
};

const renderScreen: NonNullable<
  React.ComponentProps<typeof Stack.Navigator>['screenLayout']
> = ({route, children}) => (
  <SwapScreen title={titles[route.name]}>{children}</SwapScreen>
);

// Like NexusShopStack, this stack is pushed over Main, including its tab bar.
// The swap session and the in-progress form remain mounted underneath.
const NexusSwapStack = () => (
  <Stack.Navigator
    initialRouteName="MbsxSettings"
    screenOptions={ScreenHeaderNavigationOptions}
    screenLayout={renderScreen}>
    <Stack.Screen name="ReviewSwap" component={ReviewSwap} />
    <Stack.Screen name="AddressList" component={AddressList} />
    <Stack.Screen name="CoinAddresses" component={CoinAddresses} />
    <Stack.Screen name="MbsxSettings" component={MbsxSettings} />
    <Stack.Screen name="ElectrumServers" component={ElectrumServers} />
    <Stack.Screen name="ElectrumServer" component={ElectrumServer} />
    <Stack.Screen name="CoinRateServices" component={CoinRateServices} />
    <Stack.Screen name="MbsxTerms" component={TermsOfService} />
    <Stack.Screen name="MbsxPrivacy" component={PrivacyPolicy} />
    <Stack.Screen name="MbsxDisclaimer" component={Disclaimer} />
    <Stack.Screen name="MbsxDebug" component={MbsxDebug} />
  </Stack.Navigator>
);

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.page},
});

export default NexusSwapStack;
