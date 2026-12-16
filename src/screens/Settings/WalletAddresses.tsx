import React, {useContext, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {useIsFocused} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import GlassSwitch from '../../components/Buttons/GlassSwitch';
import SegmentedPills, {
  type Segment,
} from '../../components/ButtonsV2/SegmentedPills';
import {PRIMARY_TEXT, SECONDARY_TEXT} from '../../components/Cells/GlassCard';
import ScreenHeader, {
  ScreenHeaderCard,
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from '../../components/ScreenHeader';
import {ScreenSizeContext} from '../../context/screenSize';
import {
  satsToSubunitSelector,
  subunitCodeSelector,
} from '../../reducers/settings';
import {
  selectedAccountNamesSelector,
  type ISelectedAccountNames,
} from '../../reducers/wallets';
import {
  listWalletAddresses,
  type WalletAddress,
} from '../../services/walletAddresses';
import {useAppSelector} from '../../store/hooks';

type AddressListState = {
  accounts: ISelectedAccountNames;
  addresses: WalletAddress[];
  loading: boolean;
  failed?: boolean;
};

const EMPTY_ADDRESSES: WalletAddress[] = [];
const LITECOIN = {key: 'litecoin', title: 'Litecoin'};
const MWEB = {key: 'mweb', title: 'MWEB'};
const ADDRESS_TYPES: Segment[] = [
  {key: 'all', textKey: 'all', textDomain: 'main'},
  LITECOIN,
  MWEB,
];
const ROW_PADDING = 25;
const ROW_DIVIDER = '#9797974d';

const WalletAddresses = () => {
  const {t, i18n} = useTranslation(['settingsTab', 'onboarding']);
  const {width} = useContext(ScreenSizeContext);
  const {cardHeight, rects, paddingHorizontal} = useScreenHeaderLayout();
  const headerFadeStyle = useScreenHeaderArrival();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const accounts = useAppSelector(selectedAccountNamesSelector);
  const convertToSubunit = useAppSelector(satsToSubunitSelector);
  const amountCode = useAppSelector(subunitCodeSelector);
  const [load, setLoad] = useState<AddressListState>();
  const [addressTypeIndex, setAddressTypeIndex] = useState(0);
  const [fundedOnly, setFundedOnly] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const refresh = () => setRefreshCount(count => count + 1);

  useEffect(() => {
    if (!isFocused) {
      return;
    }

    let active = true;
    setLoad(previous => ({
      accounts,
      addresses:
        previous?.accounts === accounts ? previous.addresses : EMPTY_ADDRESSES,
      loading: true,
    }));

    listWalletAddresses(accounts).then(
      addresses => {
        if (active) {
          setLoad({accounts, addresses, loading: false});
        }
      },
      () => {
        if (active) {
          setLoad({
            accounts,
            addresses: EMPTY_ADDRESSES,
            loading: false,
            failed: true,
          });
        }
      },
    );

    return () => {
      active = false;
    };
  }, [accounts, isFocused, refreshCount]);

  const currentLoad = load?.accounts === accounts ? load : undefined;
  const {
    addresses = EMPTY_ADDRESSES,
    loading = true,
    failed,
  } = currentLoad ?? {};
  const addressType = ADDRESS_TYPES[addressTypeIndex];
  const showAllAddresses = addressType.key === 'all';
  const sections = useMemo(() => {
    const litecoin: WalletAddress[] = [];
    const mweb: WalletAddress[] = [];
    for (const address of addresses) {
      if (!fundedOnly || address.balance > 0n) {
        (address.isMweb ? mweb : litecoin).push(address);
      }
    }
    return [
      {
        key: LITECOIN.key,
        titleKey: 'wallet_addresses_regular_heading',
        data: litecoin,
      },
      {key: MWEB.key, titleKey: 'wallet_addresses_mweb_heading', data: mweb},
    ].filter(
      section =>
        section.data.length > 0 &&
        (showAllAddresses || section.key === addressType.key),
    );
  }, [addresses, fundedOnly, showAllAddresses, addressType.key]);
  const rowInsets = {
    paddingLeft: Math.max(ROW_PADDING, insets.left),
    paddingRight: Math.max(ROW_PADDING, insets.right),
  };
  const headerInsets = {
    paddingLeft: Math.max(paddingHorizontal, insets.left),
    paddingRight: Math.max(paddingHorizontal, insets.right),
    paddingTop: cardHeight,
    paddingBottom: paddingHorizontal,
  };
  const fundedLabel = t('wallet_addresses_funded_only');
  const emptyMessage = fundedOnly
    ? t('wallet_addresses_funded_empty')
    : showAllAddresses
      ? t('wallet_addresses_empty')
      : t('wallet_addresses_type_empty', {type: addressType.title});

  return (
    <View style={styles.container}>
      <LinearGradient
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        colors={['#F2F8FD', '#d2e1ef00']}
      />
      <View testID="wallet-addresses-header">
        <ScreenHeaderCard />
        <View style={[styles.filters, headerInsets]}>
          <SegmentedPills
            segments={ADDRESS_TYPES}
            activeIndex={addressTypeIndex}
            onSelect={setAddressTypeIndex}
            width={width - headerInsets.paddingLeft - headerInsets.paddingRight}
            height={44}
            tone="glass"
          />
          <View style={styles.fundedFilter}>
            <Text style={styles.filterLabel}>{fundedLabel}</Text>
            <GlassSwitch
              scheme="dark"
              initialValue={fundedOnly}
              onPress={setFundedOnly}
              accessibilityLabel={fundedLabel}
            />
          </View>
        </View>
        <ScreenHeader
          rects={rects}
          paddingHorizontal={paddingHorizontal}
          titleKey="wallet_addresses"
          titleDomain="settingsTab"
          fadeStyle={headerFadeStyle}
        />
      </View>
      <SectionList
        style={styles.content}
        key={`${addressType.key}-${fundedOnly}`}
        sections={sections}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        contentContainerStyle={{paddingBottom: insets.bottom + 12}}
        stickySectionHeadersEnabled={showAllAddresses}
        keyExtractor={item => item.address}
        renderSectionHeader={({section}) =>
          showAllAddresses ? (
            <View style={[styles.sectionHeader, rowInsets]}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>
                {t(section.titleKey)}
              </Text>
            </View>
          ) : null
        }
        renderItem={({item}) => (
          <View style={[styles.addressRow, rowInsets]}>
            <Text selectable style={styles.address} textBreakStrategy="simple">
              {item.address}
            </Text>
            <View style={styles.addressDetails}>
              <Text style={styles.addressLabel}>
                {t(
                  item.isInternal
                    ? 'wallet_address_change'
                    : 'wallet_address_receive',
                )}
                {item.used && (
                  <Text style={styles.usedLabel}>
                    {` ${t('wallet_address_used')}`}
                  </Text>
                )}
              </Text>
              <Text
                style={[
                  styles.balance,
                  item.balance === 0n && styles.zeroBalance,
                ]}>
                {convertToSubunit(Number(item.balance)).toLocaleString(
                  i18n.resolvedLanguage,
                  {maximumFractionDigits: 8},
                )}{' '}
                {amountCode}
              </Text>
            </View>
          </View>
        )}
        refreshing={loading && sections.length > 0}
        onRefresh={refresh}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator
              accessibilityLabel={t('wallet_addresses_loading')}
              color="#1162E6"
              style={styles.empty}
            />
          ) : (
            <View style={styles.empty}>
              <Text accessibilityLiveRegion="polite" style={styles.status}>
                {failed ? t('wallet_addresses_error') : emptyMessage}
              </Text>
              {failed && (
                <Pressable accessibilityRole="button" onPress={refresh}>
                  <Text style={styles.retry}>{t('onboarding:try_again')}</Text>
                </Pressable>
              )}
            </View>
          )
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#F7F7F7'},
  content: {flex: 1},
  filters: {
    zIndex: 2,
    gap: 8,
  },
  fundedFilter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
    paddingVertical: 6,
  },
  filterLabel: {
    flex: 1,
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    fontSize: 14,
    color: '#FFFFFF',
  },
  sectionHeader: {
    paddingVertical: 8,
    backgroundColor: '#F2F8FD',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ROW_DIVIDER,
  },
  sectionTitle: {
    fontFamily: 'Satoshi Variable',
    fontSize: 12,
    fontWeight: '700',
    color: SECONDARY_TEXT,
    textTransform: 'uppercase',
  },
  addressRow: {
    gap: 4,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ROW_DIVIDER,
  },
  address: {
    color: PRIMARY_TEXT,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    fontWeight: '700',
    writingDirection: 'ltr',
  },
  addressDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 4,
  },
  addressLabel: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '500',
    fontSize: 13,
    color: SECONDARY_TEXT,
  },
  usedLabel: {fontWeight: '700', color: '#bb2038'},
  balance: {
    color: PRIMARY_TEXT,
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  zeroBalance: {color: SECONDARY_TEXT, fontWeight: '500'},
  empty: {alignItems: 'center', gap: 8, padding: 24},
  status: {fontSize: 15, color: '#484859', textAlign: 'center'},
  retry: {
    padding: 12,
    color: '#1162E6',
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    fontSize: 15,
  },
});

export default WalletAddresses;
