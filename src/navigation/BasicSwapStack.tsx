import React, {useCallback, useEffect} from 'react';
import {createStackNavigator} from '@react-navigation/stack';
import type {NavigationHelpers} from '@react-navigation/native';

import CreateSwap from '../screens/BasicSwap/CreateSwap';
import SwapList from '../screens/BasicSwap/SwapList';
import SwapDetail from '../screens/BasicSwap/SwapDetail';
import RequestList from '../screens/BasicSwap/RequestList';
import RequestDetail from '../screens/BasicSwap/RequestDetail';
import PayInDetail from '../screens/BasicSwap/PayInDetail';
import type {BasicSwapStackParamList} from './types';

const Stack = createStackNavigator<BasicSwapStackParamList>();

export type SwapNavigation = NavigationHelpers<BasicSwapStackParamList>;
export type SwapRouteName = keyof BasicSwapStackParamList;

interface Props {
  onScreenChange: (screen: SwapRouteName, navigation: SwapNavigation) => void;
}

type StackLayoutProps = Parameters<
  NonNullable<React.ComponentProps<typeof Stack.Navigator>['layout']>
>[0];

const SwapNavigationLayout = ({
  state,
  navigation,
  children,
  onScreenChange,
}: StackLayoutProps & Props) => {
  const name = state.routes[state.index].name;
  // A stack mounted after startup has already missed its parent's focus event.
  useEffect(
    () => onScreenChange(name, navigation),
    [name, navigation, onScreenChange],
  );
  return <>{children}</>;
};

const BasicSwapStack = ({onScreenChange}: Props) => {
  const layout = useCallback(
    (props: StackLayoutProps) => (
      <SwapNavigationLayout {...props} onScreenChange={onScreenChange} />
    ),
    [onScreenChange],
  );

  return (
    <Stack.Navigator
      initialRouteName="CreateSwap"
      screenOptions={{
        headerShown: false,
        animation: 'none',
        cardStyle: {backgroundColor: 'transparent'},
      }}
      layout={layout}>
      <Stack.Screen name="CreateSwap" component={CreateSwap} />
      <Stack.Screen name="SwapList" component={SwapList} />
      <Stack.Screen name="SwapDetail" component={SwapDetail} />
      <Stack.Screen name="RequestList" component={RequestList} />
      <Stack.Screen name="RequestDetail" component={RequestDetail} />
      <Stack.Screen name="PayInDetail" component={PayInDetail} />
    </Stack.Navigator>
  );
};

export default BasicSwapStack;
