import React, {useCallback, useContext, useMemo} from 'react';
import {StyleSheet, View} from 'react-native';
import {runOnJS, useAnimatedReaction} from 'react-native-reanimated';
import {
  createStackNavigator,
  StackNavigationOptions,
} from '@react-navigation/stack';
import {createDrawerNavigator} from '@react-navigation/drawer';
import {ScreenSizeContext} from '../context/screenSize';
import NewMain from '../screens/NewMain';
import NexusShop from '../screens/NexusShop';
import NexusSwap from '../screens/NexusSwap';
import SearchTransaction from '../screens/Wallet/SearchTransaction';
import ShopAccountDrawerContent from '../components/Drawers/ShopAccountDrawerContent';
import GlassChrome from '../components/GlassChrome';
import {DropdownHost} from '../components/DropdownLayer';
import ShopHeader from '../components/ShopHeader';
import {
  GlassChromeProvider,
  useGlassShopFeed,
  useGlassSwapFeed,
} from '../components/glassChromeFeeds';
import {CardUnderlayProvider} from '../components/cardUnderlay';
import {
  finishTabSlide,
  MainTabHeaderOriginContext,
  MainTabSlideContext,
  type TabSlide,
} from './mainTabs';
import {MainStackParamList, ShopDrawerParamList} from './types';

// The Main route: a transparent stack so the shop and the transaction search
// can present over the LIVE wallet — each plays its own hand-off against it,
// so both must stay attached and visible (a drawer or plain stack hides its
// blurred scene). The glass tab bar + canvas render once here, above every
// screen; pushed NewWalletStack screens cover the whole route, chrome
// included.

const Stack = createStackNavigator<MainStackParamList>();
const Drawer = createDrawerNavigator<ShopDrawerParamList>();

// NOTE: the account drawer belongs to the shop alone, so it wraps just that screen;
// the shop's header sits above it, so the account pill stays put as its toggle
const renderShopDrawerContent = (
  props: React.ComponentProps<typeof ShopAccountDrawerContent>,
) => <ShopAccountDrawerContent {...props} />;

function ShopDrawer(): React.JSX.Element {
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);

  return (
    <View style={styles.host}>
      <Drawer.Navigator
        screenOptions={{
          headerShown: false,
          drawerPosition: 'right',
          drawerType: 'slide',
          drawerStyle: {
            width: SCREEN_WIDTH * 0.7,
            borderTopLeftRadius: SCREEN_HEIGHT * 0.012,
            borderBottomLeftRadius: SCREEN_HEIGHT * 0.012,
            backgroundColor: 'white',
          },
          swipeEnabled: false, // Only open via button
          overlayColor: 'rgba(17, 74, 175, 0.8)',
          sceneStyle: {
            backgroundColor: 'transparent',
          },
        }}
        drawerContent={renderShopDrawerContent}>
        <Drawer.Screen name="NexusShopScreen" component={NexusShop} />
      </Drawer.Navigator>
      <ShopHeader />
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
  },
  transparentCard: {
    backgroundColor: 'transparent',
  },
});

// The screen drives its own hand-off; the navigator must not animate, dim,
// or detach the wallet underneath.
const overLiveWallet: StackNavigationOptions = {
  presentation: 'transparentModal',
  animation: 'none',
  cardOverlayEnabled: false,
  detachPreviousScreen: false,
  cardStyle: styles.transparentCard,
  gestureEnabled: false,
};

type MainLayoutProps = Parameters<
  NonNullable<React.ComponentProps<typeof Stack.Navigator>['layout']>
>[0];

// Keep feed updates local to this layer, outside the navigator's render.
const MainLayout = (props: MainLayoutProps) => <MainTabHost {...props} />;

const MainTabHost = ({state, navigation, children}: MainLayoutProps) => {
  const route = state.routes[state.index];
  const params = route.params;
  const origin =
    params && 'headerOrigin' in params ? params.headerOrigin : undefined;
  const previous = state.routes[state.index - 1]?.name;
  const target =
    typeof origin !== 'number' || state.index !== 2
      ? null
      : previous === 'NexusShop' && route.name === 'NexusSwap'
        ? 2
        : previous === 'NexusSwap' && route.name === 'NexusShop'
          ? 1
          : null;
  const shop = useGlassShopFeed();
  const swap = useGlassSwapFeed();
  const incoming = target === 2 ? swap : target === 1 ? shop : null;
  const progress = incoming?.transition;
  const height = incoming?.headerHeight;
  const slide = useMemo<TabSlide | null>(
    () => (target ? {target, progress, height} : null),
    [target, progress, height],
  );
  const finish = useCallback(
    () => finishTabSlide(navigation, route.key),
    [navigation, route.key],
  );
  useAnimatedReaction(
    () => progress?.value === 1,
    (done, wasDone) => {
      if (done && !wasDone) runOnJS(finish)();
    },
    [progress, finish],
  );
  return (
    <MainTabHeaderOriginContext.Provider
      value={typeof origin === 'number' ? origin : null}>
      <MainTabSlideContext.Provider value={slide}>
        <View style={styles.host}>
          <DropdownHost>
            {children}
            <GlassChrome navigation={navigation} routeName={route.name} />
          </DropdownHost>
        </View>
      </MainTabSlideContext.Provider>
    </MainTabHeaderOriginContext.Provider>
  );
};

function MainStack(): React.JSX.Element {
  return (
    <CardUnderlayProvider>
      <GlassChromeProvider>
        <Stack.Navigator
          screenOptions={{headerShown: false}}
          layout={MainLayout}>
          <Stack.Screen name="MainScreen" component={NewMain} />
          <Stack.Screen
            name="NexusShop"
            component={ShopDrawer}
            options={overLiveWallet}
          />
          <Stack.Screen
            name="NexusSwap"
            component={NexusSwap}
            options={overLiveWallet}
          />
          <Stack.Screen
            name="SearchTransaction"
            component={SearchTransaction}
            options={overLiveWallet}
          />
        </Stack.Navigator>
      </GlassChromeProvider>
    </CardUnderlayProvider>
  );
}

export default MainStack;
