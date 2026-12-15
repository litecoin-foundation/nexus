import React, {useCallback, useContext, useEffect, useState} from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {CopyChip} from '../../components/BasicSwap/CopyButton';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import SegmentedPills from '../../components/ButtonsV2/SegmentedPills';
import ListEmptyMessage from '../../components/ListEmptyMessage';
import {ScreenSizeContext} from '../../context/screenSize';
import {useAppSelector} from '../../store/hooks';
import {getMbsxStyles} from '../../theme/basicswap';
import {
  ENDED_DEPOSIT_STATES,
  acceptedSwap,
  describeRemoval,
  isEndedRequest,
  isOpenRequestState,
  listDeposits,
  listRequests,
  listSwaps,
  onMessage,
  removeRequests,
  requestExpired,
  sortNewestFirst,
} from '../../services/basicswap';
import {depositTimeLeft, formatExpiry, shortId} from '../../utils/basicswap/format';
import RemoveButton from '../../components/BasicSwap/RemoveButton';
import RecoveryCard, {
  useSwapRecovery,
} from '../../components/BasicSwap/RecoveryCard';
import {TimeLine} from '../../components/BasicSwap/Clock';
import {useBottomInset} from '../../components/BasicSwap/useBottomInset';
import {COIN_ICONS, swapCards} from '../../theme/basicswap/swapCards';
import {
  depositStateText,
  requestStateText,
  swapStateText,
  useAutoRemove,
  useShowRawStates,
} from '../../utils/basicswap/stateText';
import type {BasicSwapStackParamList} from '../../navigation/types';
import type {
  Deposit,
  SwapRequestSummary,
  SwapSummary,
} from '../../services/basicswap/types';

type Props = StackScreenProps<BasicSwapStackParamList, 'RequestList'>;

const FILTERS = [
  {key: 'all', title: 'All'},
  {key: 'open', title: 'Open'},
  {key: 'ended', title: 'Ended'},
  {key: 'payins', title: 'Pay-ins'},
] as const;

const Pair = ({from, to}: {from: string; to: string}) => (
  <View style={swapCards.pair}>
    {COIN_ICONS[from] ? (
      <Image source={COIN_ICONS[from]} style={swapCards.coinLogo} />
    ) : null}
    <Text style={swapCards.pairText}>{to ? `${from} → ${to}` : from}</Text>
    {COIN_ICONS[to] ? (
      <Image source={COIN_ICONS[to]} style={swapCards.coinLogoEnd} />
    ) : null}
  </View>
);

const RequestList: React.FC<Props> = ({navigation}) => {
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const {left, right} = useSafeAreaInsets();
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const bottom = useBottomInset();

  const running = useAppSelector(state => state.mbsx.running);
  const recovering = useSwapRecovery();
  const showRaw = useShowRawStates();
  const autoRemove = useAutoRemove();
  const [requests, setRequests] = useState<SwapRequestSummary[]>([]);
  const [swaps, setSwaps] = useState<SwapSummary[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');

  const fetchRequests = useCallback(() => {
    const rows = listRequests();
    if (rows) {
      setRequests(rows);
    }
    const swapRows = listSwaps();
    if (swapRows) {
      setSwaps(swapRows);
    }
    const payIns = listDeposits();
    if (payIns) {
      setDeposits(payIns);
    }
  }, []);

  // Pay-ins move on the deposit watch's polls, which send no message.
  useFocusEffect(
    useCallback(() => {
      fetchRequests();
      const timer = setInterval(fetchRequests, 3000);
      return () => clearInterval(timer);
    }, [fetchRequests]),
  );

  useEffect(() => {
    fetchRequests();
    const subscription = onMessage(fetchRequests);
    return () => subscription.remove();
  }, [fetchRequests, running]);

  const swapsOf = (request: SwapRequestSummary) =>
    swaps.filter(swap => swap.request_id === request.id);
  const statusOf = (request: SwapRequestSummary) => {
    const swap = acceptedSwap(request.state, swapsOf(request));
    return swap
      ? swapStateText(
          swap.state,
          swap.coin_from,
          swap.coin_to,
          swap.participating,
        )
      : requestStateText(request.state);
  };
  const sorted = sortNewestFirst(requests);
  const shown = sorted.filter(request => {
    if (filter === 'open') {
      return !isEndedRequest(request.state, swapsOf(request));
    }
    if (filter === 'ended') {
      return isEndedRequest(request.state, swapsOf(request));
    }
    return filter !== 'payins';
  });
  const payIns =
    filter === 'ended'
      ? []
      : filter === 'payins'
        ? [...deposits].reverse()
        : deposits.filter(deposit => !ENDED_DEPOSIT_STATES.has(deposit.state));
  const hasEntries = requests.length > 0 || deposits.length > 0;
  const showRecovery = recovering !== null && (filter === 'all' || !hasEntries);

  return (
    <View style={styles.container}>
      {requests.length > 0 && !autoRemove ? (
        <View style={styles.headerAction}>
          <RemoveButton
            testID="mbsx-remove-expired"
            label="Remove Expired"
            confirm="Permanently delete every request that drew no offer it can still accept?"
            disabled={!running}
            onConfirm={async () => {
              const rv = await removeRequests(requestExpired);
              fetchRequests();
              return describeRemoval(rv, 'Nothing expired to remove');
            }}
          />
        </View>
      ) : null}
      <ScrollView
        contentContainerStyle={[styles.scroll, {paddingBottom: bottom}]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchRequests();
              setRefreshing(false);
            }}
          />
        }>
        {hasEntries ? (
          <SegmentedPills
            segments={[...FILTERS]}
            activeIndex={FILTERS.findIndex(segment => segment.key === filter)}
            onSelect={index => setFilter(FILTERS[index].key)}
            width={SCREEN_WIDTH - left - right - 2 * styles.scroll.padding}
            tone="light"
            style={styles.listFilters}
          />
        ) : null}
        {showRecovery ? (
          <RecoveryCard count={recovering} listed={shown.length} />
        ) : null}
        {payIns.map(deposit => (
          <TouchableOpacity
            key={deposit.deposit_id}
            testID={`mbsx-payin-${deposit.deposit_id}`}
            style={swapCards.card}
            onPress={() =>
              navigation.navigate('PayInDetail', {
                depositId: deposit.deposit_id,
              })
            }>
            <Pair from={deposit.coin} to={deposit.coin_to ?? ''} />
            <Text style={swapCards.status}>
              {depositStateText(deposit.state, deposit.coin)}
            </Text>
            {showRaw ? <Text style={swapCards.id}>{deposit.state}</Text> : null}
            <TimeLine
              text={
                deposit.payable && Number(deposit.remaining) > 0
                  ? `${deposit.remaining} ${deposit.coin} still to pay · ${depositTimeLeft(deposit.expire_at)}`
                  : `${deposit.received} ${deposit.coin} received · ${depositTimeLeft(deposit.expire_at)}`
              }
            />
          </TouchableOpacity>
        ))}
        {shown.length === 0 && payIns.length === 0 ? (
          running && !showRecovery ? (
            <ListEmptyMessage
              textValue={
                hasEntries
                  ? 'No requests match this filter'
                  : 'Your swap requests will appear here'
              }
            />
          ) : null
        ) : (
          shown.map(request => (
            <TouchableOpacity
              key={request.id}
              testID={`mbsx-request-${request.id}`}
              style={swapCards.card}
              onPress={() =>
                navigation.navigate('RequestDetail', {
                  requestId: request.id,
                })
              }>
              <Pair from={request.coin_from} to={request.coin_to} />
              <Text style={swapCards.status}>{statusOf(request)}</Text>
              {showRaw ? (
                <Text style={swapCards.id}>{request.state}</Text>
              ) : null}
              <TimeLine
                text={
                  isOpenRequestState(request.state)
                    ? `${request.amount_from} ${request.coin_from} · expires ${formatExpiry(request.expire_at)}`
                    : `${request.amount_from} ${request.coin_from} · ${formatExpiry(request.created_at)}`
                }
              />
              <CopyChip
                testID={`mbsx-request-copy-${request.id}`}
                label="Request"
                value={request.id}
                display={shortId(request.id)}
                style={look.idChip}
                labelStyle={look.idLabel}
                valueStyle={look.idValue}
              />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </View>
  );
};

const look = StyleSheet.create({
  idChip: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F7FB',
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  idLabel: {
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    color: '#747E87',
    fontSize: 12,
    marginRight: 8,
  },
  idValue: {
    fontFamily: 'Satoshi Variable',
    color: '#484859',
    fontSize: 13,
  },
});

export default RequestList;
