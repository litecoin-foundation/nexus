import React, {useState} from 'react';
import {StyleSheet} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';

import AddressActions from '../AddressActions';
import {colors} from '../../theme/basicswap';
import {plainAddress} from '../../utils/basicswap/format';
import {
  SwapView,
  SwapImage,
  SwapText,
  SwapInput,
  SwapTouch,
} from './SwapLayout';

type Props = {
  coin: string;
  address: string;
  error?: string;
  refund?: boolean;
  buy?: boolean;
  onChange: (value: string) => void;
  onScan: () => void;
};

const SwapAddressField = ({
  coin,
  address,
  error,
  refund,
  buy,
  onChange,
  onScan,
}: Props) => {
  const [editing, setEditing] = useState(false);
  const prefix = buy ? 'mbsx-buy-' : 'mbsx-';
  const title = refund ? 'Refund address' : 'Receive address';
  const preview = !!address && !editing;
  return (
    <SwapView style={styles.card}>
      <SwapView style={styles.header}>
        <SwapText style={styles.label}>
          {refund ? `${coin} refund wallet` : `${coin} recipient`}
        </SwapText>
      </SwapView>
      <SwapView style={styles.inputRow}>
        <SwapView style={styles.field}>
          <SwapInput
            onFocus={() => setEditing(true)}
            onBlur={() => setEditing(false)}
            testID={buy ? 'mbsx-buy-address' : 'mbsx-address-to'}
            accessibilityLabel={`${coin} ${title}`}
            style={[styles.input, preview && styles.hiddenText]}
            placeholder={refund ? 'Refund Address' : 'Receive Address'}
            placeholderTextColor="#939DAA"
            selectionColor={colors.primary}
            underlineColorAndroid="transparent"
            autoCapitalize="none"
            autoCorrect={false}
            value={address}
            onChangeText={onChange}
          />
          {preview ? (
            <SwapText
              accessible={false}
              pointerEvents="none"
              numberOfLines={1}
              ellipsizeMode="middle"
              style={styles.preview}>
              {address}
            </SwapText>
          ) : null}
        </SwapView>
        <AddressActions
          Touch={SwapTouch}
          Icon={SwapImage}
          tintColor={colors.primary}
          testIDPrefix={prefix}
          target={title.toLowerCase()}
          onPastePress={async () => {
            const text = plainAddress(await Clipboard.getString());
            if (text) onChange(text);
          }}
          onScanPress={onScan}
        />
      </SwapView>
      {error ? (
        <SwapText testID={`${prefix}address-error`} style={styles.error}>
          {error}
        </SwapText>
      ) : null}
    </SwapView>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 23,
    borderCurve: 'continuous',
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 32,
  },
  label: {
    fontFamily: 'Satoshi Variable',
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  inputRow: {flexDirection: 'row', alignItems: 'center', marginRight: -10},
  field: {flex: 1, justifyContent: 'center'},
  hiddenText: {color: 'transparent'},
  preview: {
    position: 'absolute',
    width: '100%',
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 16,
  },
  input: {
    minHeight: 44,
    fontFamily: 'Satoshi Variable',
    fontSize: 16,
    padding: 0,
    color: colors.text,
  },
  error: {
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    color: colors.danger,
    paddingBottom: 6,
  },
});

export default SwapAddressField;
