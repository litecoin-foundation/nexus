import React, {useCallback, useContext, useEffect, useState} from 'react';
import {
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {StackScreenProps} from '@react-navigation/stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import SegmentedPills from '../../components/ButtonsV2/SegmentedPills';
import ListEmptyMessage from '../../components/ListEmptyMessage';
import {ScreenSizeContext} from '../../context/screenSize';
import {useAppSelector} from '../../store/hooks';
import {getMbsxStyles} from '../../theme/basicswap';
import {
  describeRemoval,
  isTerminalState,
  listSwaps,
  onMessage,
  removeRequests,
  requestFinished,
  reservedBalance,
  sortNewestFirst,
} from '../../services/basicswap';
import {coinString} from '../../components/BasicSwap/useSwapAmounts';
import RemoveButton from '../../components/BasicSwap/RemoveButton';
import RecoveryCard, {
  useSwapRecovery,
} from '../../components/BasicSwap/RecoveryCard';
import {formatExpiry, kindLabel, shortId} from '../../utils/basicswap/format';
import CoinPair from '../../components/BasicSwap/CoinPair';
import {TimeLine} from '../../components/BasicSwap/Clock';
import {useBottomInset} from '../../components/BasicSwap/useBottomInset';
import {swapCards} from '../../theme/basicswap/swapCards';
import {
  swapStateText,
  useAutoRemove,
  useShowRawStates,
} from '../../utils/basicswap/stateText';
import {swapSides, walletTitle} from '../../utils/basicswap/walletText';
import type {BasicSwapStackParamList} from '../../navigation/types';
import type {SwapSummary} from '../../services/basicswap/types';

type Props = StackScreenProps<BasicSwapStackParamList, 'SwapList'>;

const FILTERS = [
  {key: 'all', title: 'All'},
  {key: 'active', title: 'Active'},
  {key: 'finished', title: 'Finished'},
  {key: 'failed', title: 'Failed'},
] as const;

const SwapList: React.FC<Props> = ({navigation}) => {
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const {left, right} = useSafeAreaInsets();
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const bottom = useBottomInset();

  const running = useAppSelector(state => state.mbsx.running);
  const recovering = useSwapRecovery();
  const error = useAppSelector(state => state.mbsx.error);
  const showRaw = useShowRawStates();
  const autoRemove = useAutoRemove();
  const [swaps, setSwaps] = useState<SwapSummary[]>([]);
  const [reserved, setReserved] = useState<bigint | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');

  const fetchSwaps = useCallback(() => {
    const rows = listSwaps();
    if (rows) {
      setSwaps(rows);
    }
    if (!running) {
      setReserved(null);
      return;
    }
    reservedBalance()
      .then(setReserved)
      .catch(() => setReserved(null));
  }, [running]);

  useFocusEffect(fetchSwaps);

  // Refetches when `running` flips, since the first focus happens while the
  // core is still starting and reads nothing.
  useEffect(() => {
    fetchSwaps();
    const subscription = onMessage(fetchSwaps);
    return () => subscription.remove();
  }, [fetchSwaps, running]);

  const sorted = sortNewestFirst(swaps);
  const failedState = (state: string) =>
    isTerminalState(state) && state !== 'COMPLETED';
  const shown = sorted.filter(swap => {
    if (filter === 'active') {
      return !isTerminalState(swap.state);
    }
    if (filter === 'finished') {
      return swap.state === 'COMPLETED';
    }
    if (filter === 'failed') {
      return failedState(swap.state);
    }
    return true;
  });
  const hasSwaps = swaps.length > 0;
  const showRecovery = recovering !== null && (filter === 'all' || !hasSwaps);

  return (
    <View style={styles.container}>
      {hasSwaps && !autoRemove ? (
        <View style={styles.headerAction}>
          {/* A swap on its own leaves the request that funded it behind. */}
          <RemoveButton
            testID="mbsx-remove-finished"
            label="Remove Finished"
            confirm="Permanently delete every finished swap, with its history and keys, and the requests they belong to?"
            disabled={!running}
            onConfirm={async () => {
              const rv = await removeRequests(requestFinished);
              fetchSwaps();
              return describeRemoval(rv, 'Nothing finished to remove');
            }}
          />
        </View>
      ) : null}
      {hasSwaps && reserved !== null && reserved > 0n ? (
        <Text style={styles.empty}>
          {`Reserved for swaps: ${coinString(Number(reserved) / 1e8)} LTC`}
        </Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ScrollView
        contentContainerStyle={[styles.scroll, {paddingBottom: bottom}]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchSwaps();
              setRefreshing(false);
            }}
          />
        }>
        {hasSwaps ? (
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
        {shown.length === 0 ? (
          running && !showRecovery ? (
            <ListEmptyMessage
              textValue={
                hasSwaps
                  ? 'No swaps match this filter'
                  : 'Your swaps will appear here'
              }
            />
          ) : null
        ) : (
          shown.map(swap => {
            const title = walletTitle(swap.state);
            const sides = swapSides(swap);
            const sentence = swapStateText(
              swap.state,
              swap.coin_from,
              swap.coin_to,
              swap.participating,
            );
            return (
              <TouchableOpacity
                key={swap.id}
                style={swapCards.card}
                onPress={() =>
                  navigation.navigate('SwapDetail', {swapId: swap.id})
                }>
                <View style={swapCards.historyState}>
                  <Text style={swapCards.historyTitle}>{title}</Text>
                  {sentence.toLowerCase() === title.toLowerCase() ? null : (
                    <Text style={swapCards.historySub}>{sentence}</Text>
                  )}
                  {showRaw ? (
                    <Text style={swapCards.historySub}>{swap.state}</Text>
                  ) : null}
                </View>
                <View style={swapCards.historyRow}>
                  <CoinPair from={sides.sendCoin} to={sides.receiveCoin} />
                  <View style={swapCards.historyMid}>
                    {swap.kind ? (
                      <Text style={swapCards.historySub}>
                        {kindLabel(swap.kind)}
                      </Text>
                    ) : null}
                    <Text style={swapCards.historySub} numberOfLines={1}>
                      {shortId(swap.id)}
                    </Text>
                  </View>
                  <View style={swapCards.historyAmounts}>
                    <Text style={swapCards.historyIn} numberOfLines={1}>
                      {`+ ${sides.receiveAmount} ${sides.receiveCoin}`}
                    </Text>
                    <Text style={swapCards.historyOut} numberOfLines={1}>
                      {`− ${sides.sendAmount} ${sides.sendCoin}`}
                    </Text>
                    <TimeLine
                      align="end"
                      text={formatExpiry(swap.created_at)}
                      textStyle={swapCards.historyOut}
                    />
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

export default SwapList;
