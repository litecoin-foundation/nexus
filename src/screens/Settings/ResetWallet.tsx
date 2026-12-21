import React, {useState, useRef, useContext} from 'react';
import {StyleSheet, View, Alert, DeviceEventEmitter} from 'react-native';
import {StackNavigationProp} from '@react-navigation/stack';
import {RouteProp} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';

import WhiteButtonV2 from '../../components/ButtonsV2/WhiteButtonV2';
import {useFixedBottomStyle} from '../../components/ButtonsV2/fixedBottomStyle';
import ScreenHeader, {
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from '../../components/ScreenHeader';
import PlasmaModal from '../../components/Modals/PlasmaModal';
import PinModalContent from '../../components/Modals/PinModalContent';
import {resetPincode} from '../../reducers/authentication';
import {stopLnd} from '../../reducers/lightning';
import {useAppDispatch} from '../../store/hooks';
import {sleep} from '../../utils/poll';
import {purgeStore} from '../../store';
import {deleteLNDDir} from '../../utils/file';
import {resetToLoading} from '../../navigation/NavigationService';

import {ScreenSizeContext} from '../../context/screenSize';
import TranslateText from '../../components/TranslateText';
import GradientBackground from '../../components/GradientBackground';

type RootStackParamList = {
  ResetWallet: undefined;
  Main: {
    isInitial: boolean;
  };
  Loading: undefined;
};

interface Props {
  navigation: StackNavigationProp<RootStackParamList, 'ResetWallet'>;
  route: RouteProp<RootStackParamList, 'ResetWallet'>;
}

const ResetWallet: React.FC<Props> = () => {
  const dispatch = useAppDispatch();

  const {t} = useTranslation('settingsTab');

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_WIDTH, SCREEN_HEIGHT);
  const {rects, paddingHorizontal} = useScreenHeaderLayout();
  const headerFadeStyle = useScreenHeaderArrival();
  const fixedBottomStyle = useFixedBottomStyle();

  const [isPinModalOpened, setIsPinModalOpened] = useState(false);
  const pinModalAction = useRef<string>('reset-wallet-auth');
  function openPinModal(action: string) {
    pinModalAction.current = action;
    setIsPinModalOpened(true);
  }

  const handleAuthenticationRequired = (action: string) => {
    return new Promise<void>((resolve, reject) => {
      openPinModal(action);
      const subscription = DeviceEventEmitter.addListener(action, bool => {
        if (bool === true) {
          setIsPinModalOpened(false);
          subscription.remove();
          resolve();
        } else if (bool === false) {
          subscription.remove();
          reject();
        }
      });
    });
  };

  const handleReset = async () => {
    dispatch(resetPincode());
    // A daemon left running keeps the deleted wallet open and refuses the next start
    await dispatch(stopLnd());
    await purgeStore();
    await deleteLNDDir();
    await sleep(4000);
    resetToLoading();
  };

  return (
    <>
      <GradientBackground style={styles.container}>
        <View style={styles.body}>
          <TranslateText
            textKey="resetting_wallet"
            domain="settingsTab"
            maxSizeInPixels={SCREEN_HEIGHT * 0.035}
            textStyle={styles.title}
            numberOfLines={3}
          />
          <TranslateText
            textKey="resetting_wallet_warning"
            domain="settingsTab"
            maxSizeInPixels={SCREEN_HEIGHT * 0.022}
            textStyle={styles.subtitle}
            numberOfLines={4}
          />
          <TranslateText
            textKey="mweb_missing_note"
            domain="settingsTab"
            maxSizeInPixels={SCREEN_HEIGHT * 0.022}
            textStyle={styles.subtitle}
            numberOfLines={4}
          />
        </View>

        <View style={fixedBottomStyle}>
          <WhiteButtonV2
            textKey="continue_reset"
            textDomain="settingsTab"
            onPress={() => {
              handleAuthenticationRequired('reset-wallet-auth').then(() =>
                Alert.alert(t('reset_wallet'), t('reset_warning'), [
                  {
                    text: t('cancel'),
                    onPress: () => setIsPinModalOpened(false),
                  },
                  {text: t('ok'), onPress: () => handleReset()},
                ]),
              );
            }}
          />
        </View>
        <ScreenHeader
          rects={rects}
          paddingHorizontal={paddingHorizontal}
          fadeStyle={headerFadeStyle}
          interactive={!isPinModalOpened}
        />
      </GradientBackground>

      <PlasmaModal
        isOpened={isPinModalOpened}
        close={() => setIsPinModalOpened(false)}
        isFromBottomToTop={true}
        animDuration={250}
        gapInPixels={0}
        backSpecifiedStyle={{backgroundColor: 'rgba(19,58,138, 0.6)'}}
        renderBody={(_, __, ___, ____, cardTranslateAnim: any) => (
          <PinModalContent
            cardTranslateAnim={cardTranslateAnim}
            close={() => setIsPinModalOpened(false)}
            handleValidationFailure={() =>
              DeviceEventEmitter.emit(pinModalAction.current, false)
            }
            handleValidationSuccess={() =>
              DeviceEventEmitter.emit(pinModalAction.current, true)
            }
          />
        )}
      />
    </>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    container: {
      width: '100%',
      height: '100%',
    },
    body: {
      width: '100%',
      height: '100%',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      padding: screenHeight * 0.03,
    },
    title: {
      width: '100%',
      color: '#fff',
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '700',
      fontSize: screenHeight * 0.03,
      textAlign: 'center',
    },
    subtitle: {
      width: '100%',
      maxWidth: '100%',
      color: '#fff',
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '700',
      fontSize: screenHeight * 0.02,
      textAlign: 'center',
      opacity: 0.9,
      marginTop: screenHeight * 0.04,
    },
  });

export default ResetWallet;
