import React, {useContext} from 'react';
import {StyleSheet, View} from 'react-native';

import {ScreenSizeContext} from '../context/screenSize';
import TranslateText from './TranslateText';

type Props = Pick<
  React.ComponentProps<typeof TranslateText>,
  'textKey' | 'textValue' | 'domain'
>;

const ListEmptyMessage: React.FC<Props> = props => {
  const {width, height} = useContext(ScreenSizeContext);

  return (
    <View
      style={{
        marginTop: height * 0.017,
        paddingVertical: height * 0.01,
        paddingHorizontal: width * 0.1,
      }}>
      <TranslateText
        {...props}
        textStyle={[styles.text, {fontSize: height * 0.015}]}
        maxSizeInPixels={height * 0.02}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  text: {
    color: '#747E87',
    fontFamily: 'Satoshi Variable',
    fontStyle: 'normal',
    fontWeight: '700',
    letterSpacing: -0.28,
    textAlign: 'center',
  },
});

export default ListEmptyMessage;
