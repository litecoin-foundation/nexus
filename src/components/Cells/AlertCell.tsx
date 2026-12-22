import React, {useState, useContext, useLayoutEffect, useCallback} from 'react';
import {View, TouchableOpacity, StyleSheet} from 'react-native';
import {useTranslation} from 'react-i18next';

import LitecoinIcon from '../LitecoinIcon';
import GlassSwitch from '../Buttons/GlassSwitch';
import {SECONDARY_TEXT} from './GlassCard';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setAlertAvailability, updateLastTimePrice} from '../../reducers/alerts';
import {formatTxDate} from '../../utils/date';
import {fetchResolve} from '../../utils/tor';

import TranslateText from '../../components/TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';

interface AlertData {
  index: number;
  value: number;
  valueInLocal: string;
  isPositive: boolean;
  isFired: boolean;
  lastTimePriceCache: number;
  lastTimePriceCachedAt: number;
}

interface LastPriceResponse {
  timestamp?: number;
}

interface Props {
  data: AlertData;
  onPress: (index: number) => void;
}

const AlertCell: React.FC<Props> = props => {
  const {data, onPress} = props;

  const {width, height} = useContext(ScreenSizeContext);
  const styles = getStyles(width, height);
  const {t} = useTranslation('alertsTab');

  const dispatch = useAppDispatch();
  const currencySymbol = useAppSelector(
    state => state.settings!.currencySymbol,
  );
  const torEnabled = useAppSelector(state => state.settings!.torEnabled);

  const handleSwitch = useCallback(
    (value: boolean) => {
      dispatch(setAlertAvailability(data.index, value));
    },
    [dispatch, data.index],
  );

  const handlePress = useCallback(() => {
    onPress(data.index);
  }, [onPress, data.index]);

  const [lastTimePrice, setLastTimePrice] = useState('');

  useLayoutEffect(() => {
    const abortController = new AbortController();

    const getLastTimePrice = async () => {
      try {
        // do not update too often, max every 10 mins
        if (
          (data.lastTimePriceCachedAt || 0) <
          Math.floor(Date.now() / 1000) - 600
        ) {
          const price = data.value;
          const resData: LastPriceResponse = await fetchResolve(
            'https://api.nexuswallet.com/api/prices/lastprice',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                price,
              }),
              signal: abortController.signal,
            },
            torEnabled,
          );

          if (resData.timestamp) {
            dispatch(updateLastTimePrice(data.index, resData.timestamp));
            setLastTimePrice(formatTxDate(resData.timestamp));
          } else {
            setLastTimePrice('');
          }
        } else {
          setLastTimePrice(formatTxDate(data.lastTimePriceCache));
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          return;
        }
        setLastTimePrice('');
      }
    };

    getLastTimePrice();

    return () => {
      abortController.abort();
    };
  }, [dispatch, data, torEnabled]);

  return (
    <TouchableOpacity
      style={styles.container}
      activeOpacity={0.75}
      onPress={handlePress}>
      <LitecoinIcon size={Math.max(height * 0.046, 32)} />
      <View style={styles.details}>
        <TranslateText
          textValue={`${t('when_ltc')} ${t(data.isPositive ? 'above' : 'below').toLocaleLowerCase()}`}
          maxSizeInPixels={height * 0.017}
          textStyle={styles.text}
          numberOfLines={2}
        />
        <TranslateText
          textValue={`${currencySymbol}${data.valueInLocal}`}
          maxSizeInPixels={height * 0.027}
          textStyle={styles.valueText}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
        {lastTimePrice ? (
          <TranslateText
            textKey="last_time"
            domain="alertsTab"
            maxSizeInPixels={height * 0.015}
            textStyle={styles.dateText}
            numberOfLines={2}
            interpolationObj={{date: lastTimePrice}}
          />
        ) : null}
      </View>
      <GlassSwitch
        scheme="light"
        initialValue={!data.isFired}
        onPress={handleSwitch}
      />
    </TouchableOpacity>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    container: {
      minHeight: Math.max(screenHeight * 0.1, 68),
      marginHorizontal: screenWidth * 0.04,
      marginTop: screenWidth * 0.025,
      paddingVertical: Math.max(screenHeight * 0.014, 10),
      paddingRight: screenWidth * 0.04,
      borderRadius: screenHeight * 0.028,
      borderCurve: 'continuous',
      backgroundColor: 'rgba(255,255,255,0.96)',
      flexDirection: 'row',
      alignItems: 'center',
    },
    details: {
      flex: 1,
      minWidth: 0,
      marginRight: screenWidth * 0.03,
      gap: screenHeight * 0.003,
    },
    text: {
      color: SECONDARY_TEXT,
      fontSize: screenHeight * 0.016,
      fontWeight: '600',
      letterSpacing: -0.18,
    },
    valueText: {
      color: '#1162E6',
      fontSize: screenHeight * 0.027,
      fontWeight: '700',
      letterSpacing: -0.39,
    },
    dateText: {
      color: SECONDARY_TEXT,
      fontSize: screenHeight * 0.013,
      fontWeight: '500',
      letterSpacing: -0.28,
    },
  });

export default React.memo(AlertCell);
