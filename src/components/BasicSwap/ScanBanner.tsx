import React, {useEffect, useRef, useState} from 'react';
import {Animated, Easing, StyleSheet, Text, View} from 'react-native';

import {useAppSelector} from '../../store/hooks';
import {getInfo, onMessage} from '../../services/basicswap';
import {coinName} from '../../utils/basicswap/stateText';
import {colors} from '../../theme/basicswap';
import type {MbsxDepositScan} from '../../services/basicswap/types';

type Entry = {
  coin: string;
  scan: MbsxDepositScan;
  scanned: number;
  catchUp: number;
};

const readScans = (): Entry[] =>
  Object.entries(getInfo()?.coins ?? {}).flatMap(([coin, info]) =>
    info.deposit_scan
      ? [
          {
            coin,
            scan: info.deposit_scan,
            scanned: Number(info.scanned_height ?? -1),
            catchUp: Number(info.catch_up_height ?? -1),
          },
        ]
      : [],
  );

const grouped = (n: number) =>
  String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const title = (entry: Entry) =>
  (entry.scan.rescan === true ? 'Rescanning ' : 'Scanning for ') +
  coinName(entry.coin) +
  ' Pay-ins';

const fraction = ({scan, scanned}: Entry) => {
  if (
    scan.state !== 'scanning' ||
    scan.from_height === undefined ||
    Number(scan.to_height) < Number(scan.from_height)
  ) {
    return -1;
  }
  const done = scanned - Number(scan.from_height) + 1;
  const total = Number(scan.to_height) - Number(scan.from_height) + 1;
  return Math.min(Math.max(done / total, 0), 1);
};

const detail = (entry: Entry) => {
  const s = entry.scan;
  const wait = ` New ${coinName(entry.coin)} pay-ins wait until it finishes.`;
  if (s.from_height === undefined) {
    return 'Checking pay-in addresses.' + wait;
  }
  if (s.state === 'searching') {
    return 'Finding the block to start from.' + wait;
  }
  if (s.state === 'catching_up') {
    const block = entry.catchUp > 0 ? ` Block ${grouped(entry.catchUp)}.` : '';
    return 'Checking earlier blocks for pay-ins found later.' + block + wait;
  }
  if (s.state === 'checking') {
    return 'Checking whether the outputs found are spent.' + wait;
  }
  if (fraction(entry) < 0) {
    return 'Starting.' + wait;
  }
  const at = Math.max(entry.scanned, Number(s.from_height));
  return `Block ${grouped(at)} of ${grouped(Number(s.to_height))}.` + wait;
};

const Track: React.FC<{progress: number}> = ({progress}) => {
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const sweeping = progress < 0;

  useEffect(() => {
    if (!sweeping || width === 0) {
      return;
    }
    x.setValue(-width / 4);
    const loop = Animated.loop(
      Animated.timing(x, {
        toValue: width,
        duration: 1400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [sweeping, width, x]);

  return (
    <View
      style={styles.track}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {sweeping ? (
        <Animated.View
          style={[
            styles.fill,
            {width: width / 4, transform: [{translateX: x}]},
          ]}
        />
      ) : (
        <View style={[styles.fill, {width: width * progress}]} />
      )}
    </View>
  );
};

const ScanBanner = ({inset = false}: {inset?: boolean}) => {
  const running = useAppSelector(state => state.mbsx.running);
  const [scans, setScans] = useState<Entry[]>([]);

  useEffect(() => {
    if (!running) {
      setScans([]);
      return;
    }
    const poll = () => setScans(readScans());
    poll();
    const timer = setInterval(poll, 2000);
    const subscription = onMessage(poll);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [running]);

  if (scans.length === 0) {
    return null;
  }
  return (
    <View style={[styles.banner, inset && styles.inset]}>
      {scans.map(entry => (
        <View
          key={entry.coin}
          testID={`scan-banner-${entry.coin}`}
          style={styles.row}>
          <Text style={styles.title}>{title(entry)}</Text>
          <Text
            testID={`scan-banner-detail-${entry.coin}`}
            style={styles.detail}>
            {detail(entry)}
          </Text>
          <Track progress={fraction(entry)} />
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.infoBg,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  inset: {
    marginHorizontal: '4%',
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 18,
    borderCurve: 'continuous',
  },
  row: {
    gap: 6,
  },
  title: {
    color: colors.infoFg,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    fontWeight: '700',
  },
  detail: {
    color: colors.infoFg,
    fontFamily: 'Satoshi Variable',
    fontSize: 12,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.track,
    overflow: 'hidden',
  },
  fill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
});

export default ScanBanner;
