import React, {useState} from 'react';
import {StyleSheet} from 'react-native';
import {
  SwapView,
  SwapImage,
  SwapText,
  SwapInput,
  SwapTouch,
} from './SwapLayout';
import {colors} from '../../theme/basicswap';
import SwapCoinPicker from './SwapCoinPicker';
import type {AmountSide} from './useSwapAmounts';

type Props = {
  side: AmountSide;
  coin: string;
  id: string;
  amount: string;
  fiat: string;
  currency: string;
  balance?: string;
  coins: string[];
  onPick: (coin: string) => void;
  onAmount: (amount: string) => void;
  onFiat: (fiat: string) => void;
  onHalf?: () => void;
  onMax?: () => void;
};

const SwapAmountCard = ({
  side,
  coin,
  id,
  amount,
  fiat,
  currency,
  balance,
  coins,
  onPick,
  onAmount,
  onFiat,
  onHalf,
  onMax,
}: Props) => {
  const [width, setWidth] = useState(0);
  const send = side === 'from';
  const label = send ? 'Send' : 'Receive';
  // Budget for wide digits and the caret. Let the native field scroll if
  // the precision exceeds the space available at a legible font size.
  const fontSize =
    width && amount
      ? Math.max(
          16,
          Math.min(36, Math.floor((width - 6) / (amount.length * 0.63))),
        )
      : 36;
  return (
    <SwapView style={[styles.card, !send && styles.receive]}>
      <SwapView style={styles.header}>
        <SwapText style={styles.label}>{label}</SwapText>
        {balance ? (
          <SwapView style={styles.balance}>
            <SwapImage
              style={styles.wallet}
              source={require('../../assets/icons/wallet-icon.png')}
            />
            <SwapText
              style={styles.available}
              numberOfLines={1}
              adjustsFontSizeToFit>
              {`${balance} ${coin}`}
            </SwapText>
          </SwapView>
        ) : null}
        {onHalf && onMax ? (
          <SwapView style={styles.shortcuts}>
            <SwapTouch
              accessibilityRole="button"
              accessibilityLabel="Use half the balance"
              hitSlop={{top: 8, bottom: 8}}
              style={styles.shortcut}
              testID="mbsx-half"
              disabled={!balance}
              onPress={onHalf}>
              <SwapText
                maxFontSizeMultiplier={1.25}
                style={[styles.action, !balance && styles.disabled]}>
                Half
              </SwapText>
            </SwapTouch>
            <SwapTouch
              accessibilityRole="button"
              accessibilityLabel="Use maximum available"
              hitSlop={{top: 8, bottom: 8}}
              style={styles.shortcut}
              testID="mbsx-max"
              disabled={!balance}
              onPress={onMax}>
              <SwapText
                maxFontSizeMultiplier={1.25}
                style={[styles.action, !balance && styles.disabled]}>
                Max
              </SwapText>
            </SwapTouch>
          </SwapView>
        ) : null}
      </SwapView>
      <SwapView style={styles.row}>
        <SwapCoinPicker
          side={side}
          coin={coin}
          id={id}
          coins={coins}
          onSelect={onPick}
        />
        <SwapView
          style={styles.fields}
          onLayout={event => setWidth(event.nativeEvent.layout.width)}>
          <SwapInput
            testID={`mbsx-amount-${side}`}
            accessibilityLabel={`${label} amount ${coin}`}
            style={[styles.amount, {fontSize}]}
            maxFontSizeMultiplier={1.2}
            placeholder="0.00"
            placeholderTextColor="#B4BBC6"
            selectionColor={colors.primary}
            value={amount}
            onChangeText={onAmount}
            keyboardType="decimal-pad"
            autoCorrect={false}
            underlineColorAndroid="transparent"
          />
          <SwapView style={styles.fiatRow}>
            <SwapInput
              testID={`mbsx-usd-${side}`}
              accessibilityLabel={`${label} amount in ${currency}`}
              style={[styles.fiat, styles.fiatInput]}
              placeholder="0.00"
              placeholderTextColor={colors.textSecondary}
              selectionColor={colors.primary}
              value={fiat}
              onChangeText={onFiat}
              keyboardType="decimal-pad"
              autoCorrect={false}
              underlineColorAndroid="transparent"
            />
            <SwapText style={styles.fiat}>{currency}</SwapText>
          </SwapView>
        </SwapView>
      </SwapView>
    </SwapView>
  );
};

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: 15,
    paddingTop: 13,
    paddingBottom: 12,
    borderRadius: 25,
    borderCurve: 'continuous',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.white,
  },
  receive: {backgroundColor: '#FCFCFD', borderColor: colors.track},
  header: {flexDirection: 'row', minHeight: 28, alignItems: 'center', gap: 8},
  label: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: colors.text,
    fontSize: 16,
  },
  balance: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  wallet: {
    width: 14,
    height: 14,
    tintColor: colors.textSecondary,
    resizeMode: 'contain',
  },
  available: {
    flexShrink: 1,
    fontFamily: 'Satoshi Variable',
    fontWeight: '600',
    fontSize: 13,
    color: colors.textSecondary,
  },
  shortcuts: {marginLeft: 'auto', flexDirection: 'row', gap: 5},
  shortcut: {
    minWidth: 44,
    minHeight: 28,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: colors.infoBg,
  },
  action: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    fontSize: 13,
    color: colors.primary,
  },
  disabled: {color: colors.textSecondary},
  row: {marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 10},
  fields: {flex: 1},
  amount: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: colors.text,
    minHeight: 48,
    padding: 0,
    textAlign: 'right',
    textAlignVertical: 'center',
  },
  fiatRow: {flexDirection: 'row', alignItems: 'center', gap: 4},
  fiat: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '500',
    fontSize: 15,
    color: colors.textSecondary,
  },
  fiatInput: {flex: 1, textAlign: 'right', minHeight: 30, padding: 0},
});

export default SwapAmountCard;
