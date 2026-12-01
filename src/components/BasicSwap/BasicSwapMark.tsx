import React from 'react';
import {StyleSheet, View} from 'react-native';
import {SvgXml} from 'react-native-svg';

import {basicswapLogoXml} from '../../assets/icons/basicswapLogo';

const BasicSwapMark = ({width = 108}: {width?: number}) => (
  <View style={styles.row}>
    <SvgXml xml={basicswapLogoXml} width={width} height={(width * 32) / 121} />
  </View>
);

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default BasicSwapMark;
