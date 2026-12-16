import React, {useCallback, useContext, useState} from 'react';
import {Image, ScrollView, Text, TouchableOpacity, View} from 'react-native';
import {StackScreenProps} from '@react-navigation/stack';
import {useFocusEffect} from '@react-navigation/native';

import {ScreenSizeContext} from '../../context/screenSize';
import {
  isCompiled,
  savedAddresses,
  type SavedAddress,
} from '../../services/basicswap';
import {PAY_IN_COINS} from '../../services/basicswap/coins';
import {shortAddress} from '../../utils/basicswap/format';
import {getMbsxStyles} from '../../theme/basicswap';
import {useBottomInset} from '../../components/BasicSwap/useBottomInset';
import {COIN_ICONS, swapCards} from '../../theme/basicswap/swapCards';
import type {NexusSwapStackParamList} from '../../navigation/types';

type Props = StackScreenProps<NexusSwapStackParamList, 'AddressList'>;

const AddressList: React.FC<Props> = ({navigation}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const bottom = useBottomInset();

  const [byCoin, setByCoin] = useState<Record<string, SavedAddress[]>>({});
  useFocusEffect(
    useCallback(() => {
      const next: Record<string, SavedAddress[]> = {};
      for (const coin of PAY_IN_COINS.filter(isCompiled)) {
        try {
          next[coin] = savedAddresses(coin);
        } catch {
          next[coin] = [];
        }
      }
      setByCoin(next);
    }, []),
  );

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.scroll, {paddingBottom: bottom}]}>
        {PAY_IN_COINS.filter(isCompiled).map(coin => {
          const saved = byCoin[coin] ?? [];
          const latest = saved[0];
          const latestName = latest
            ? latest.label || shortAddress(latest.address)
            : '';
          return (
            <TouchableOpacity
              key={coin}
              testID={`mbsx-addresses-${coin}`}
              style={swapCards.card}
              onPress={() => navigation.navigate('CoinAddresses', {coin})}>
              <View style={swapCards.pair}>
                {COIN_ICONS[coin] ? (
                  <Image source={COIN_ICONS[coin]} style={swapCards.coinLogo} />
                ) : null}
                <Text style={swapCards.pairText}>{coin}</Text>
              </View>
              <Text style={swapCards.meta}>
                {saved.length === 0
                  ? 'No addresses'
                  : `${saved.length} address${saved.length === 1 ? '' : 'es'}`}
              </Text>
              {latestName ? (
                <Text style={swapCards.id}>{latestName}</Text>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

export default AddressList;
