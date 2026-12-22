import React, {useContext, useEffect, useState} from 'react';
import {View, Text, StyleSheet, Pressable, Platform} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {StackNavigationProp} from '@react-navigation/stack';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {walletKitListUnspent} from 'react-native-nitro-lndltc';

import ConvertField from '../InputFields/ConvertField';
import BuyPad from '../Numpad/BuyPad';
import BlueButtonV2, {BUTTON_HEIGHT_RATIO} from '../ButtonsV2/BlueButtonV2';
import {useFixedBottomStyle} from '../ButtonsV2/fixedBottomStyle';
import {useAppSelector, useAppDispatch} from '../../store/hooks';
import {
  satsToSubunitSelector,
  subunitSymbolSelector,
} from '../../reducers/settings';
import {
  resetInputs,
  updatePrivateAmount,
  updateRegularAmount,
} from '../../reducers/input';

import TranslateText from '../TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';
import {estimateMWEBTransaction} from '../../utils/estimateFee';
import {NUMPAD_GAP_RATIO, PADDING_RATIO} from './cardLayout';

const DUST_THRESHOLD = 546;

type RootStackParamList = {
  Convert: undefined;
  ConfirmConvert: {
    isRegular: boolean;
    regularAmount: string;
    privateAmount: string;
    regularConfirmedBalance: string;
    privateConfirmedBalance: string;
  };
};

interface Props {
  navigation: StackNavigationProp<RootStackParamList, 'Convert'>;
  // the view's height in Send's card, from below its title row to the card's
  // bottom, see Send's convertTop
  containerHeight: number;
}

const Convert: React.FC<Props> = ({containerHeight}) => {
  const dispatch = useAppDispatch();
  const navigation = useNavigation<Props['navigation']>();

  const [activeField, setActiveField] = useState<'regular' | 'private'>(
    'regular',
  );
  const {regularConfirmedBalance, privateConfirmedBalance} = useAppSelector(
    state => state.balance!,
  );
  const {regularAmount, privateAmount} = useAppSelector(
    state => state.input!.convert,
  );
  const convertToSubunit = useAppSelector(state =>
    satsToSubunitSelector(state),
  );
  const amountSymbol = useAppSelector(state => subunitSymbolSelector(state));

  const amount = Number(
    activeField === 'regular' ? regularAmount : privateAmount,
  );
  const balance = Number(
    activeField === 'regular'
      ? regularConfirmedBalance
      : privateConfirmedBalance,
  );
  const isConvertDisabled =
    !Number.isFinite(amount) ||
    !(
      amount >= convertToSubunit(DUST_THRESHOLD) &&
      amount <= convertToSubunit(balance)
    );

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);

  const fixedBottomStyle = useFixedBottomStyle();
  // what the convert button takes up above the card's bottom edge
  const buttonClearance =
    fixedBottomStyle.bottom + SCREEN_HEIGHT * BUTTON_HEIGHT_RATIO;
  const styles = getStyles(
    SCREEN_WIDTH,
    SCREEN_HEIGHT,
    containerHeight,
    buttonClearance,
  );

  useEffect(() => {
    return function cleanup() {
      dispatch(resetInputs());
    };
  }, [dispatch]);

  const onChange = (value: string) => {
    if (activeField === 'regular') {
      dispatch(updateRegularAmount(value));
    } else if (activeField === 'private') {
      dispatch(updatePrivateAmount(value));
    }
  };

  const pressArrow = () => {
    if (activeField === 'regular') {
      setActiveField('private');
    } else if (activeField === 'private') {
      setActiveField('regular');
    }
    dispatch(resetInputs());
  };

  // animation
  const rotation = useSharedValue(0);
  const scaler = useSharedValue(1);

  useEffect(() => {
    rotation.value = withTiming(activeField === 'private' ? 180 : 0, {
      duration: 300,
    });
  }, [rotation, activeField]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{rotate: `${rotation.value}deg`}],
  }));

  // arrow button animation
  const motionStyle = useAnimatedStyle(() => {
    return {
      transform: [{scale: scaler.value}],
    };
  });

  const onPressIn = () => {
    scaler.value = withSpring(0.9, {mass: 1});
  };

  const onPressOut = () => {
    scaler.value = withSpring(1, {mass: 0.7});
  };

  const calculateMaxFee = async (destination: 'regular' | 'private') => {
    try {
      // Fetch all UTXOs
      const listUnspentResponse = await walletKitListUnspent({});
      if (!listUnspentResponse || !listUnspentResponse.utxos) {
        console.error('No UTXOs available for fee estimation');
        return;
      }

      // Filter for non-MWEB UTXOs (regular/public UTXOs)
      const regularUtxos = listUnspentResponse.utxos.filter(
        utxo => utxo.addressType !== 6,
      );

      // Filter for MWEB UTXOs (private UTXOs)
      const mwebUtxos = listUnspentResponse.utxos.filter(
        utxo => utxo.addressType === 6,
      );

      if (regularUtxos.length === 0 && destination === 'private') {
        console.log('Convert ALL (regular -> private): no regular balance');
        dispatch(updateRegularAmount('0'));
        return;
      }

      if (mwebUtxos.length === 0) {
        console.log('Convert ALL (private -> regular): no private balance');
        dispatch(updatePrivateAmount('0'));
        return;
      }

      // input structure
      const regularInputs = regularUtxos.map(() => ({type: 'P2WPKH'}));
      const mwebInputs = mwebUtxos.map(() => ({}));

      // MWEB to P2WPKH (peg-out)
      const pegOut = {
        inputs: [],
        outputs: [{type: 'P2WPKH'}], // Regular output
        mwebInputs: mwebInputs,
        mwebOutputs: [{}], // MWEB change output
        mwebKernels: [{pegout: true}], // Peg-out kernel with weight 4
      };

      // P2WPKH to MWEB (peg-in)
      const pegIn = {
        inputs: regularInputs,
        outputs: [
          {type: 'witness_mweb_pegin'}, // Peg-in output
        ],
        mwebOutputs: [{}, {}], // 2 MWEB outputs (actual + change)
        mwebKernels: [{hasStealthExcess: true, pegin: true}], // Peg-in kernel with stealth
      };

      // Estimate fee for this transaction
      const estimate = estimateMWEBTransaction(
        destination === 'private' ? pegIn : pegOut,
        10,
        100,
      );
      const estimatedFee = estimate.fees.total;

      // Calculate total input amount from regular UTXOs
      const totalRegularInputAmount = regularUtxos.reduce(
        (sum, utxo) => sum + Number(utxo.amountSat),
        0,
      );

      // Calculate total input amount from private UTXOs
      const totalPrivateInputAmount = mwebUtxos.reduce(
        (sum, utxo) => sum + Number(utxo.amountSat),
        0,
      );

      if (destination === 'private') {
        const total = totalRegularInputAmount - estimatedFee;
        const fee = Math.max(0, total) / 100000000;
        dispatch(updateRegularAmount(fee.toFixed(8)));
      } else if (destination === 'regular') {
        const total = totalPrivateInputAmount - estimatedFee - 99;
        const fee = Math.max(0, total) / 100000000;
        dispatch(updatePrivateAmount(fee.toFixed(8)));
      }
    } catch {
      if (destination === 'private') {
        dispatch(updateRegularAmount('0'));
      } else {
        dispatch(updatePrivateAmount('0'));
      }
    }
  };

  const handleConvert = () => {
    if (isConvertDisabled) {
      return;
    }
    navigation.navigate('ConfirmConvert', {
      isRegular: activeField === 'regular',
      regularAmount,
      privateAmount,
      regularConfirmedBalance,
      privateConfirmedBalance,
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.inputsContainer}>
        <View style={styles.fieldContainer}>
          <TranslateText
            textKey="regular_ltc"
            domain="convertTab"
            textStyle={styles.smallText}
            numberOfLines={1}
            maxSizeInPixels={SCREEN_HEIGHT * 0.013}
          />
          <ConvertField
            active={activeField === 'regular'}
            amount={regularAmount}
            handlePress={() => {
              setActiveField('regular');
              dispatch(resetInputs());
            }}
            setMax={() => calculateMaxFee('private')}
          />
          <Text style={styles.smallText}>
            {convertToSubunit(regularConfirmedBalance)}
            {amountSymbol}
          </Text>
        </View>

        <Animated.View style={[styles.arrowButtonContainer, motionStyle]}>
          <Pressable
            testID="convert-direction"
            style={styles.arrowButton}
            onPress={pressArrow}
            onPressIn={onPressIn}
            onPressOut={onPressOut}>
            <Animated.Image
              style={[styles.arrowImage, animatedStyle]}
              source={require('../../assets/images/arrow-convert.png')}
            />
          </Pressable>
        </Animated.View>

        <View style={styles.fieldContainer}>
          <TranslateText
            textKey="private_ltc"
            domain="convertTab"
            textStyle={styles.smallText}
            numberOfLines={1}
            maxSizeInPixels={SCREEN_HEIGHT * 0.013}
          />
          <ConvertField
            active={activeField === 'private'}
            amount={privateAmount}
            handlePress={() => {
              setActiveField('private');
              dispatch(resetInputs());
            }}
            setMax={() => calculateMaxFee('regular')}
          />
          <Text style={styles.smallText}>
            {convertToSubunit(privateConfirmedBalance)}
            {amountSymbol}
          </Text>
        </View>
      </View>

      <View style={styles.bottomContainer}>
        <View style={styles.col}>
          <View style={styles.numpadContainer}>
            {Platform.OS === 'android' ? (
              <BuyPad
                onChange={(value: string) => onChange(value)}
                currentValue={
                  activeField === 'regular' ? regularAmount : privateAmount
                }
                extraSmall
              />
            ) : (
              <BuyPad
                onChange={(value: string) => onChange(value)}
                currentValue={
                  activeField === 'regular' ? regularAmount : privateAmount
                }
                small
              />
            )}
          </View>

          <View style={styles.buttonSpacer} />
        </View>
      </View>

      <View style={fixedBottomStyle}>
        <BlueButtonV2
          textKey="convert_button"
          textDomain="convertTab"
          onPress={handleConvert}
          disabled={isConvertDisabled}
        />
      </View>
    </View>
  );
};

const getStyles = (
  screenWidth: number,
  screenHeight: number,
  containerHeight: number,
  buttonClearance: number,
) =>
  StyleSheet.create({
    container: {
      width: screenWidth,
      height: containerHeight,
      paddingHorizontal: screenWidth * PADDING_RATIO,
    },
    inputsContainer: {
      flexDirection: 'row',
      justifyContent: 'space-evenly',
    },
    fieldContainer: {
      flex: 1,
      flexDirection: 'column',
      justifyContent: 'center',
    },
    bottomContainer: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
    },
    col: {
      gap: screenHeight * NUMPAD_GAP_RATIO,
      alignItems: 'center',
    },
    numpadContainer: {
      width: screenWidth,
    },
    buttonSpacer: {
      height: buttonClearance,
    },
    smallText: {
      fontFamily: 'Satoshi Variable',
      fontSize: screenHeight * 0.013,
      fontStyle: 'normal',
      fontWeight: '700',
      color: '#7C96AE',
    },
    arrowButtonContainer: {
      marginHorizontal: screenWidth * 0.024,
      justifyContent: 'center',
    },
    arrowButton: {
      backgroundColor: '#2C72FF',
      borderRadius: 10,
      height: screenHeight * 0.055,
      width: screenHeight * 0.055,
      alignItems: 'center',
      justifyContent: 'center',
    },
    arrowImage: {
      height: 13,
      width: 20,
    },
  });

export default Convert;
