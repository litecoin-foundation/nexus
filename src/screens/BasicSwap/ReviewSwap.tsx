import React, {useContext, useState} from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type {StackScreenProps} from '@react-navigation/stack';
import {useIsFocused} from '@react-navigation/native';
import BlueButtonV2 from '../../components/ButtonsV2/BlueButtonV2';
import {HOST_COIN} from '../../services/basicswap/coins';
import {GAP_RATIO} from '../../components/ButtonsV2/fixedBottomStyle';
import CustomSafeAreaView from '../../components/CustomSafeAreaView';
import {ScreenSizeContext} from '../../context/screenSize';
import CopyButton from '../../components/BasicSwap/CopyButton';
import {
  useSwapMarket,
  useSwapQuote,
} from '../../components/BasicSwap/useSwapQuote';
import {useSubmitSwap} from '../../components/BasicSwap/useSubmitSwap';
import {
  RATE_TOLERANCE,
  coinString,
} from '../../components/BasicSwap/useSwapAmounts';
import {
  NO_OFFERS_WARNING,
  offersAvailable,
  offersEstimateText,
  providersText,
  useOffersEstimate,
} from '../../components/BasicSwap/useOffersEstimate';
import type {NexusSwapStackParamList} from '../../navigation/types';
import {colors} from '../../theme/basicswap';
import {COIN_ICONS, coinPlate} from '../../theme/basicswap/swapCards';
import {coinName} from '../../utils/basicswap/stateText';
import {IOS_SWAP_MONITORING_NOTICE} from '../../utils/basicswap/walletText';

type Props = StackScreenProps<NexusSwapStackParamList, 'ReviewSwap'>;

const Amount = ({
  label,
  amount,
  coin,
  price,
  currency,
  receive,
}: {
  label: string;
  amount: string;
  coin: string;
  price: number;
  currency: string;
  receive?: boolean;
}) => {
  const {width} = useContext(ScreenSizeContext);
  // On narrow phones the ticker can sit with the icon, leaving the entire
  // right column for the user's exact amount.
  const compact = width < 360;
  return (
    <View style={styles.leg}>
      <View style={[styles.badge, {backgroundColor: coinPlate(coin)}]}>
        <Image source={COIN_ICONS[coin]} style={styles.logo} />
      </View>
      <View style={styles.asset}>
        <Text
          accessibilityLabel={label}
          style={styles.caption}
          numberOfLines={1}
          adjustsFontSizeToFit>
          {compact && receive ? 'Minimum' : label}
        </Text>
        <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit>
          {compact ? coin : coinName(coin)}
        </Text>
      </View>
      <View style={styles.amounts}>
        <Text
          style={[styles.amount, receive && styles.blue]}
          numberOfLines={1}
          adjustsFontSizeToFit>
          {compact ? amount : `${amount} ${coin}`}
        </Text>
        {price > 0 ? (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.caption, styles.right]}>
            {`≈ ${(Number(amount) * price).toFixed(2)} ${currency}`}
          </Text>
        ) : null}
      </View>
    </View>
  );
};

const Detail = ({
  label,
  value,
  testID,
}: {
  label: string;
  value: string;
  testID?: string;
}) => (
  <View style={styles.detail}>
    <Text style={styles.caption}>{label}</Text>
    <Text testID={testID} style={styles.value}>
      {value}
    </Text>
  </View>
);

const Address = ({label, address}: {label: string; address: string}) => (
  <View style={styles.address}>
    <View style={styles.addressText}>
      <Text style={styles.caption}>{label}</Text>
      <Text style={styles.destination} selectable>
        {address}
      </Text>
    </View>
    <CopyButton
      label={`Copy ${label.toLowerCase()}`}
      value={address}
      style={styles.copy}
    />
  </View>
);

const Warning = ({
  testID,
  text,
  acknowledged,
  onAcknowledge,
}: {
  testID: string;
  text: string;
  acknowledged: boolean;
  onAcknowledge: () => void;
}) => (
  <TouchableOpacity
    testID={testID}
    accessibilityRole="checkbox"
    accessibilityState={{checked: acknowledged}}
    onPress={onAcknowledge}
    style={styles.warning}>
    <Text style={styles.warningText}>{text}</Text>
    <View style={styles.accept}>
      <View style={[styles.check, acknowledged && styles.checked]}>
        {acknowledged ? (
          <Image
            source={require('../../assets/icons/tick-icon.png')}
            style={styles.tick}
          />
        ) : null}
      </View>
      <Text style={styles.acceptLabel}>I understand and want to continue</Text>
    </View>
  </TouchableOpacity>
);

const ReviewSwap = (props: Props) => {
  const {route} = props;
  const {width, height} = useContext(ScreenSizeContext);
  const gutter = width * GAP_RATIO;
  const {order, account, slippage} = route.params;
  const {
    sendCoin,
    receiveCoin,
    amountFrom,
    amountTo,
    receiveAddress,
    refundAddress,
  } = order;
  const payIn = sendCoin !== HOST_COIN;
  const focused = useIsFocused();
  const market = useSwapMarket(sendCoin, receiveCoin);
  const pricing = useSwapQuote(order, market);
  const {priceFrom, priceTo, currency, marketLabel, serverWarning} = market;
  const {quote, quoteBps, feeParts, raisedNote, blockNote, spendNote} = pricing;
  const estimate = useOffersEstimate(
    focused && payIn && market.running
      ? {
          coin_from: sendCoin,
          amount_from: amountFrom,
          coin_to: receiveCoin,
          min_amount_to: amountTo,
        }
      : null,
    true,
  );
  const noOffers =
    payIn && estimate?.state === 'answered' && !offersAvailable(estimate);
  const [noOffersAcknowledged, setNoOffersAcknowledged] = useState(false);
  const [acknowledgedRate, setAcknowledgedRate] = useState('');
  const [inverse, setInverse] = useState(false);
  const minimum = Number(amountTo) / Number(amountFrom);
  const reference = priceFrom > 0 && priceTo > 0 ? priceFrom / priceTo : null;
  const deviation = reference ? minimum / reference - 1 : 0;
  const rateWarning =
    Math.abs(deviation) > RATE_TOLERANCE
      ? `You would receive ${Math.round(Math.abs(deviation) * 100)}% ${deviation < 0 ? 'less' : 'more'} than ${market.referenceName}.`
      : '';
  const accountChanged = account !== market.ltcAccount;
  const canSubmit =
    focused &&
    pricing.canGetOffers &&
    !accountChanged &&
    (!rateWarning || acknowledgedRate === rateWarning) &&
    (!noOffers || noOffersAcknowledged);
  const {submit, busy, error, prompt, viewRequest} = useSubmitSwap(
    props,
    market,
    pricing,
    canSubmit,
  );
  const rate = (ratio: number) => {
    const value = inverse ? 1 / ratio : ratio;
    const rounded = coinString(value);
    const displayed =
      rounded && rounded !== '0' ? rounded : value.toPrecision(4);
    return `1 ${inverse ? receiveCoin : sendCoin} ≈ ${displayed} ${inverse ? sendCoin : receiveCoin}`;
  };
  const problem =
    error ||
    blockNote ||
    spendNote ||
    (accountChanged
      ? 'The selected wallet changed. Go back and review this swap again.'
      : !market.connected || !market.info?.connected
        ? 'Waiting for the swap server…'
        : !payIn && !market.balances
          ? 'Checking your balance…'
          : !pricing.canGetOffers
            ? 'Check the amounts and addresses before continuing.'
            : '');

  return (
    <View style={styles.screen} testID="mbsx-confirm">
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <Amount
            label={payIn ? 'You pay in' : 'You send'}
            coin={sendCoin}
            amount={amountFrom}
            price={priceFrom}
            currency={currency}
          />
          <View style={styles.path}>
            <View style={styles.arrowCircle}>
              <Image
                source={require('../../assets/images/arrow-down.png')}
                style={styles.arrow}
              />
            </View>
            <View style={styles.rule} />
          </View>
          <Amount
            label="Receive at least"
            coin={receiveCoin}
            amount={amountTo}
            price={priceTo}
            currency={currency}
            receive
          />
        </View>

        {rateWarning ? (
          <Warning
            testID="mbsx-rate-warning"
            text={rateWarning}
            acknowledged={acknowledgedRate === rateWarning}
            onAcknowledge={() =>
              setAcknowledgedRate(prev =>
                prev === rateWarning ? '' : rateWarning,
              )
            }
          />
        ) : null}
        {noOffers ? (
          <Warning
            testID="mbsx-no-offers-warning"
            text={NO_OFFERS_WARNING}
            acknowledged={noOffersAcknowledged}
            onAcknowledge={() => setNoOffersAcknowledged(prev => !prev)}
          />
        ) : null}
        <View style={styles.card} testID="mbsx-quote">
          <View style={styles.heading}>
            <Text style={styles.title}>Rates & fees</Text>
            <TouchableOpacity
              accessibilityRole="button"
              testID="mbsx-invert-rates"
              accessibilityLabel="Invert displayed rates"
              hitSlop={6}
              style={styles.invert}
              onPress={() => setInverse(prev => !prev)}>
              <Image
                style={styles.swap}
                source={require('../../assets/icons/switch-arrow.png')}
              />
            </TouchableOpacity>
          </View>
          <Detail
            label="Minimum rate"
            value={rate(minimum)}
            testID="mbsx-minimum-rate"
          />
          <Detail
            label="Market rate"
            value={reference ? rate(reference) : 'Unavailable'}
            testID="mbsx-reference"
          />
          {reference ? <Text style={styles.source}>{marketLabel}</Text> : null}
          <View style={styles.divider} />
          {slippage ? <Detail label="Max slippage" value={slippage} /> : null}
          <Detail
            label="Swap fee"
            value={quote ? `${quoteBps / 100}%` : 'Unavailable'}
          />
          {feeParts.length ? (
            <Text style={styles.source}>{feeParts.join(' + ')}</Text>
          ) : null}
          {raisedNote ? (
            <Text style={styles.note} testID="mbsx-fee-raised">
              {raisedNote}
            </Text>
          ) : null}
          {serverWarning ? (
            <Text style={styles.warningText} testID="mbsx-server-price-note">
              {serverWarning}
            </Text>
          ) : null}
          {payIn ? (
            <>
              <View style={styles.divider} />
              <Detail
                testID="mbsx-offers-estimate"
                label="Offers now"
                value={offersEstimateText(estimate)}
              />
              <Text style={styles.note}>
                {estimate && providersText(estimate)
                  ? providersText(estimate) + ' '
                  : ''}
                Offers can change before your payment confirms.
              </Text>
            </>
          ) : null}
        </View>
        <View style={styles.card}>
          {receiveCoin === HOST_COIN ? (
            <Detail label="Receive in" value="Nexus Wallet" />
          ) : (
            <Address
              label={`${receiveCoin} recipient`}
              address={receiveAddress}
            />
          )}
          {payIn ? (
            <>
              <View style={styles.divider} />
              <Address
                label={`${sendCoin} refund address`}
                address={refundAddress}
              />
            </>
          ) : null}
        </View>
        {Platform.OS === 'ios' ? (
          <View style={styles.info}>
            <Image
              source={require('../../assets/icons/info-icon.png')}
              style={styles.infoIcon}
            />
            <Text style={styles.monitor}>{IOS_SWAP_MONITORING_NOTICE}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={{
          paddingHorizontal: gutter,
          paddingTop: height * 0.01,
          paddingBottom: gutter,
        }}>
        <CustomSafeAreaView
          styles={styles.footer}
          edges={Platform.OS === 'android' ? ['bottom'] : []}>
          {problem ? (
            <ScrollView style={styles.problemArea} alwaysBounceVertical={false}>
              <Text
                testID="mbsx-error"
                accessibilityLiveRegion="polite"
                style={styles.problem}>
                {problem}
              </Text>
            </ScrollView>
          ) : null}
          {viewRequest ? (
            <BlueButtonV2
              testID="mbsx-request"
              textValue="View request"
              disabled={busy}
              onPress={viewRequest}
            />
          ) : (
            <BlueButtonV2
              testID="mbsx-submit"
              textValue={payIn ? 'Get pay-in address' : 'Get offers'}
              loading={busy}
              onPress={submit}
              disabled={!canSubmit}
            />
          )}
        </CustomSafeAreaView>
      </View>
      {prompt}
    </View>
  );
};

const font = {fontFamily: 'Satoshi Variable', color: colors.text};
const bold = {...font, fontWeight: '700' as const};
const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.page},
  content: {paddingHorizontal: '4%', paddingVertical: 16, gap: 12},
  card: {
    backgroundColor: colors.white,
    borderRadius: 25,
    borderCurve: 'continuous',
    padding: 17,
  },
  leg: {flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48},
  badge: {width: 38, height: 38, borderRadius: 19, overflow: 'hidden'},
  logo: {width: '100%', height: '100%', resizeMode: 'contain'},
  caption: {...font, fontSize: 14, color: colors.textSecondary},
  asset: {maxWidth: '33%'},
  name: {...bold, fontSize: 17, marginTop: 2},
  amounts: {flex: 1, gap: 2},
  right: {textAlign: 'right'},
  amount: {...bold, width: '100%', fontSize: 23, textAlign: 'right'},
  blue: {color: colors.primary},
  path: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingLeft: 6,
    marginVertical: 6,
  },
  arrowCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.infoBg,
  },
  arrow: {
    width: 14,
    height: 14,
    tintColor: colors.primary,
    resizeMode: 'contain',
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.track,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {...bold, fontSize: 18},
  invert: {
    width: 40,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swap: {
    width: 17,
    height: 17,
    tintColor: colors.primary,
    transform: [{rotate: '90deg'}],
  },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingVertical: 5,
    columnGap: 8,
    rowGap: 3,
  },
  value: {...bold, fontSize: 15, marginLeft: 'auto', textAlign: 'right'},
  source: {
    ...font,
    color: colors.textSecondary,
    textAlign: 'right',
    fontSize: 13,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.track,
    marginVertical: 10,
  },
  address: {flexDirection: 'row', alignItems: 'center', gap: 8},
  addressText: {flex: 1, gap: 5},
  destination: {...font, fontWeight: '600', fontSize: 15, lineHeight: 21},
  copy: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
  },
  note: {
    ...font,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    marginTop: 4,
  },
  info: {
    flexDirection: 'row',
    gap: 9,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  infoIcon: {
    height: 16,
    width: 16,
    tintColor: colors.textSecondary,
    marginTop: 2,
  },
  monitor: {
    ...font,
    color: colors.textSecondary,
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  warning: {borderRadius: 20, backgroundColor: '#FFF2EC', padding: 16, gap: 10},
  warningText: {...font, fontSize: 14, lineHeight: 20, color: '#973920'},
  accept: {flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32},
  check: {
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.grayMedium,
    width: 22,
    height: 22,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: {borderColor: colors.primary, backgroundColor: colors.primary},
  tick: {width: 14, height: 14, tintColor: colors.white},
  acceptLabel: {...bold, flex: 1, fontSize: 14},
  footer: {gap: 10},
  problemArea: {flexGrow: 0, maxHeight: 100},
  problem: {...font, color: '#A73724', fontSize: 14, lineHeight: 19},
});
export default ReviewSwap;
