import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  BackHandler,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutRectangle,
} from 'react-native';
import Animated, {
  FadeInDown,
  FadeInUp,
  FadeOutDown,
  FadeOutUp,
} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';

import {ScreenSizeContext} from '../../context/screenSize';
import {DropdownLayer} from '../DropdownLayer';
import {getTabBarBandHeight} from '../glassTabBarLayout';
import {SwapView, SwapImage, SwapText, SwapTouch} from './SwapLayout';
import {colors} from '../../theme/basicswap';
import {coinPlate, COIN_ICONS} from '../../theme/basicswap/swapCards';
import {coinName} from '../../utils/basicswap/stateText';
import type {AmountSide} from './useSwapAmounts';

type Props = {
  side: AmountSide;
  coin: string;
  id: string;
  coins: string[];
  onSelect: (coin: string) => void;
};

const ROW_HEIGHT = 50;
const GAP = 6;

const SwapCoinPicker = ({side, coin, id, coins, onSelect}: Props) => {
  const {width, height} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const trigger = useRef<React.ElementRef<typeof TouchableOpacity>>(null);
  const [anchor, setAnchor] = useState<LayoutRectangle | null>(null);
  const open = !!anchor;
  const close = useCallback(() => setAnchor(null), []);

  // Measure again if dismissing the keyboard moved the underlying scroll view.
  const measure = useCallback(() => {
    trigger.current?.measureInWindow((x, y, w, h) => {
      if (w && h) setAnchor({x, y, width: w, height: h});
    });
  }, []);
  useFocusEffect(useCallback(() => () => close(), [close]));
  useEffect(() => {
    if (!open) return;
    const keyboard = Keyboard.addListener('keyboardDidHide', measure);
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => {
      keyboard?.remove();
      back?.remove();
    };
  }, [open, close, measure]);
  useEffect(close, [close, width, height]);

  const toggle = () => {
    if (open) return close();
    Keyboard.dismiss();
    measure();
  };
  const menuWidth = Math.min(252, width - insets.left - insets.right - 32);
  const left = Math.max(
    insets.left + 16,
    Math.min(anchor?.x ?? 0, width - insets.right - menuWidth - 16),
  );
  const below = (anchor?.y ?? 0) + (anchor?.height ?? 0) + GAP;
  const roomBelow =
    height - getTabBarBandHeight(height, insets.bottom) - below - 8;
  const roomAbove = (anchor?.y ?? 0) - insets.top - 16;
  const menuHeight = Math.max(1, coins.length) * ROW_HEIGHT + 14;
  const above = roomBelow < menuHeight && roomAbove > roomBelow;

  return (
    <>
      <SwapTouch
        ref={trigger}
        testID={`${id}-pill`}
        accessibilityRole="button"
        accessibilityState={{expanded: open}}
        accessibilityLabel={`Choose coin to ${side === 'from' ? 'send' : 'receive'}${coin ? ', ' + coinName(coin) : ''}`}
        style={[
          styles.pill,
          (!coin || open) && styles.active,
          !coin && styles.empty,
        ]}
        onPress={toggle}>
        {coin ? (
          <SwapView style={[styles.badge, {backgroundColor: coinPlate(coin)}]}>
            <SwapImage source={COIN_ICONS[coin]} style={styles.logo} />
          </SwapView>
        ) : null}
        <SwapText
          testID={coin ? undefined : 'mbsx-select-coin-note'}
          maxFontSizeMultiplier={1.3}
          style={[styles.label, (!coin || open) && styles.blue]}>
          {coin || 'Select coin'}
        </SwapText>
        <SwapImage
          source={require('../../assets/images/forward.png')}
          style={[
            styles.chevron,
            (!coin || open) && styles.blueArrow,
            open && styles.up,
          ]}
        />
      </SwapTouch>
      {anchor ? (
        <DropdownLayer>
          <View style={styles.layer} collapsable={false}>
            <Pressable
              testID={`${id}-dismiss`}
              accessibilityLabel="Close coin list"
              accessibilityRole="button"
              style={StyleSheet.absoluteFill}
              onPress={close}
            />
            <Animated.View
              testID={`${id}-dropdown`}
              accessibilityRole="menu"
              onAccessibilityEscape={close}
              entering={(above ? FadeInDown : FadeInUp)
                .duration(190)
                .withInitialValues({
                  opacity: 0,
                  transform: [{translateY: above ? 9 : -9}],
                })}
              exiting={(above ? FadeOutDown : FadeOutUp).duration(120)}
              style={[
                styles.menu,
                {
                  left,
                  width: menuWidth,
                  maxHeight: Math.min(
                    menuHeight,
                    above ? roomAbove : roomBelow,
                  ),
                },
                above ? {bottom: height - anchor.y + GAP} : {top: below},
              ]}>
              <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
                {coins.map(ticker => {
                  const selected = coin === ticker;
                  return (
                    <TouchableOpacity
                      key={ticker}
                      testID={`${id}-${ticker}`}
                      accessibilityRole="menuitem"
                      accessibilityState={{selected}}
                      style={[styles.row, selected && styles.selected]}
                      onPress={() => {
                        close();
                        onSelect(ticker);
                      }}>
                      <View
                        style={[
                          styles.badge,
                          {backgroundColor: coinPlate(ticker)},
                        ]}>
                        <Image
                          source={COIN_ICONS[ticker]}
                          style={styles.logo}
                        />
                      </View>
                      <Text
                        style={[styles.name, selected && styles.blue]}
                        numberOfLines={1}
                        adjustsFontSizeToFit>
                        {coinName(ticker)}
                      </Text>
                      <Text style={[styles.ticker, selected && styles.blue]}>
                        {ticker}
                      </Text>
                      {selected ? (
                        <Image
                          source={require('../../assets/images/checkBlue.png')}
                          style={styles.tick}
                        />
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
                {!coins.length ? (
                  <Text style={styles.noCoins}>No coins available</Text>
                ) : null}
              </ScrollView>
            </Animated.View>
          </View>
        </DropdownLayer>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  badge: {width: 28, height: 28, borderRadius: 14, overflow: 'hidden'},
  logo: {width: '100%', height: '100%', resizeMode: 'contain'},
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 46,
    paddingLeft: 9,
    paddingRight: 14,
    borderRadius: 25,
    backgroundColor: '#F0F2F6',
  },
  active: {backgroundColor: colors.infoBg},
  empty: {paddingLeft: 14},
  label: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    fontSize: 16,
    color: colors.text,
  },
  blue: {color: colors.primary},
  chevron: {
    width: 12,
    height: 12,
    resizeMode: 'contain',
    tintColor: colors.textSecondary,
    transform: [{rotate: '90deg'}],
  },
  blueArrow: {tintColor: colors.primary},
  up: {transform: [{rotate: '-90deg'}]},
  layer: {...StyleSheet.absoluteFillObject, zIndex: 10},
  menu: {
    position: 'absolute',
    padding: 6,
    backgroundColor: colors.white,
    borderRadius: 23,
    borderCurve: 'continuous',
    borderColor: '#E9EDF4',
    borderWidth: 1,
    boxShadow: [
      {offsetX: 0, offsetY: 10, blurRadius: 30, color: 'rgba(24,47,84,0.14)'},
      {offsetX: 0, offsetY: 2, blurRadius: 6, color: 'rgba(24,47,84,0.06)'},
    ],
  },
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    borderRadius: 17,
  },
  selected: {backgroundColor: colors.infoBg},
  name: {
    flex: 1,
    fontFamily: 'Satoshi Variable',
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  ticker: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '600',
    fontSize: 13,
    color: colors.textSecondary,
  },
  tick: {
    width: 16,
    height: 16,
    resizeMode: 'contain',
  },
  noCoins: {
    fontFamily: 'Satoshi Variable',
    color: colors.textSecondary,
    lineHeight: ROW_HEIGHT,
    textAlign: 'center',
  },
});

export default SwapCoinPicker;
