import React, {useState} from 'react';
import {Keyboard, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';

import AddressActions from '../AddressActions';
import type {SavedAddress} from '../../services/basicswap';
import {colors} from '../../theme/basicswap';
import {plainAddress, shortAddress} from '../../utils/basicswap/format';
import {
  SwapView,
  SwapImage,
  SwapText,
  SwapInput,
  SwapTouch,
} from './SwapLayout';
import SwapPickerSheet from './SwapPickerSheet';

type Props = {
  coin: string;
  address: string;
  saved: SavedAddress[];
  error?: string;
  refund?: boolean;
  buy?: boolean;
  onChange: (value: string) => void;
  onManage: () => void;
  onScan: () => void;
};

const SwapAddressField = ({
  coin,
  address,
  saved,
  error,
  refund,
  buy,
  onChange,
  onManage,
  onScan,
}: Props) => {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const prefix = buy ? 'mbsx-buy-' : 'mbsx-';
  const title = refund ? 'Refund address' : 'Receive address';
  const preview = !!address && !editing;
  const selected = saved.find(entry => entry.address === address);
  const manage = () => {
    setOpen(false);
    onManage();
  };
  return (
    <SwapView style={styles.card}>
      <SwapView style={styles.header}>
        <SwapText style={styles.label}>
          {refund
            ? coin
              ? `${coin} refund wallet`
              : 'Refund wallet'
            : coin
              ? `${coin} recipient`
              : 'Recipient'}
        </SwapText>
        <SwapTouch
          testID={`${prefix}addresses`}
          accessibilityRole="button"
          accessibilityLabel={`${coin} address book`}
          disabled={!coin}
          hitSlop={6}
          style={[styles.picker, !coin && styles.disabled]}
          onPress={() => {
            Keyboard.dismiss();
            if (saved.length) setOpen(true);
            else manage();
          }}>
          <SwapText style={styles.link} numberOfLines={1}>
            {selected?.label ||
              (coin && !saved.length ? 'Add address' : 'Saved')}
          </SwapText>
          <SwapImage
            source={require('../../assets/images/forward.png')}
            style={styles.chevron}
          />
        </SwapTouch>
      </SwapView>
      <SwapView style={styles.inputRow}>
        <SwapView style={styles.field}>
          <SwapInput
            onFocus={() => setEditing(true)}
            onBlur={() => setEditing(false)}
            testID={buy ? 'mbsx-buy-address' : 'mbsx-address-to'}
            accessibilityLabel={`${coin} ${title}`}
            style={[styles.input, preview && styles.hiddenText]}
            editable={!!coin}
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
          disabled={!coin}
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
      {open ? (
        <SwapPickerSheet
          title={`${coin} addresses`}
          onClose={() => setOpen(false)}>
          <View testID={`${prefix}saved-addresses`}>
            {saved.map(entry => (
              <TouchableOpacity
                key={entry.address}
                testID={`${prefix}saved-${entry.address}`}
                accessibilityRole="button"
                accessibilityState={{selected: entry.address === address}}
                style={[
                  styles.option,
                  entry.address === address && styles.selected,
                ]}
                onPress={() => {
                  onChange(entry.address);
                  setOpen(false);
                }}>
                {entry.label ? (
                  <Text style={styles.label}>{entry.label}</Text>
                ) : null}
                <Text style={styles.address}>
                  {shortAddress(entry.address)}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              testID={`${prefix}manage-addresses`}
              accessibilityRole="button"
              style={styles.option}
              onPress={manage}>
              <Text style={styles.link}>Manage addresses</Text>
            </TouchableOpacity>
          </View>
        </SwapPickerSheet>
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
    gap: 10,
    justifyContent: 'space-between',
    minHeight: 32,
  },
  label: {
    fontFamily: 'Satoshi Variable',
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minHeight: 32,
  },
  link: {
    flexShrink: 1,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  chevron: {
    width: 11,
    height: 11,
    resizeMode: 'contain',
    tintColor: colors.primary,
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
  disabled: {opacity: 0.35},
  option: {padding: 14, borderRadius: 16, gap: 3},
  selected: {backgroundColor: colors.infoBg},
  address: {
    fontFamily: 'Satoshi Variable',
    fontSize: 15,
    color: colors.textSecondary,
  },
  error: {
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    color: colors.danger,
    paddingBottom: 6,
  },
});

export default SwapAddressField;
