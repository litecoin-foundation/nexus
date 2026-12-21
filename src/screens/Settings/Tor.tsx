import React, {useEffect, useContext, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {StackNavigationProp} from '@react-navigation/stack';
import {RouteProp} from '@react-navigation/native';

import Card from '../../components/Card';
import WhiteButtonV2 from '../../components/ButtonsV2/WhiteButtonV2';
import {useFixedBottomStyle} from '../../components/ButtonsV2/fixedBottomStyle';
import ScreenHeader, {
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from '../../components/ScreenHeader';
import WarningModal from '../../components/Modals/WarningModal';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setTorEnabled} from '../../reducers/settings';
import {checkTorStatus} from '../../utils/tor';

import TranslateText from '../../components/TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';
import GradientBackground from '../../components/GradientBackground';

type RootStackParamList = {
  Tor: undefined;
  Settings: {
    updateHeader?: boolean;
  };
};

interface Props {
  navigation: StackNavigationProp<RootStackParamList, 'Tor'>;
  route: RouteProp<RootStackParamList, 'Tor'>;
}

const Tor: React.FC<Props> = props => {
  const {navigation} = props;
  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_WIDTH, SCREEN_HEIGHT);
  const {rects, paddingHorizontal} = useScreenHeaderLayout();
  const headerFadeStyle = useScreenHeaderArrival();
  const fixedBottomStyle = useFixedBottomStyle();

  const dispatch = useAppDispatch();
  const {t} = useTranslation('settingsTab');
  const torEnabled = useAppSelector(state => state.settings!.torEnabled);

  const [torStatus, setTorStatus] = useState('');
  const [torSwitchInProcess, setTorSwitchInProcess] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false);

  // 1s timer
  const [tick, setTick] = useState(Math.floor(Date.now() / 1000));
  useEffect(() => {
    const intervalId = setInterval(() => {
      setTick(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const abortController = new AbortController();

    const setStatus = async () => {
      try {
        const state = await checkTorStatus();
        if (abortController.signal.aborted) {
          return;
        }
        switch (state) {
          case 'starting':
            setTorStatus('tor_starting');
            return;
          case 'running':
            setTorStatus('tor_running');
            return;
          case 'stopping':
            setTorStatus('tor_stopping');
            return;
          case 'stopped':
            setTorStatus('tor_stopped');
            return;
          default:
            setTorStatus('tor_error');
            return;
        }
      } catch (error) {
        if (!abortController.signal.aborted) {
          console.error('Tor status check failed:', error);
        }
      }
    };

    if (!torSwitchInProcess) {
      setStatus();
    }

    return () => {
      abortController.abort();
    };
  }, [tick, torSwitchInProcess]);

  const handleTorSwitch = async () => {
    setTorSwitchInProcess(true);
    if (torEnabled) {
      setTorStatus('tor_stopping');
    } else {
      setTorStatus('tor_starting');
    }
    const processed = await dispatch(setTorEnabled(!torEnabled));
    if (processed) {
      setTorSwitchInProcess(false);
      setShowRestartModal(true);
    }
  };

  return (
    <GradientBackground style={styles.container}>
      <View style={styles.cardContainer}>
        <Card
          titleText={t('enable_tor')}
          descTextKey="enable_tor_note"
          descTextDomain="settingsTab"
          imageSource={require('../../assets/icons/disguise-icon.png')}
        />
      </View>

      <View style={fixedBottomStyle}>
        <TranslateText
          textValue={
            t('tor_status_enabled') +
            ' ' +
            torEnabled +
            '          ' +
            t('tor_status') +
            ' ' +
            t(torStatus)
          }
          maxSizeInPixels={SCREEN_HEIGHT * 0.022}
          textStyle={styles.statusTitle}
          numberOfLines={1}
        />
        <WhiteButtonV2
          textKey={torEnabled ? 'turn_tor_off' : 'turn_tor_on'}
          textDomain="settingsTab"
          onPress={handleTorSwitch}
          disabled={torSwitchInProcess}
        />
      </View>

      <WarningModal
        isVisible={showRestartModal}
        close={() => setShowRestartModal(false)}
        textDomain="settingsTab"
        textKey="restart_required_message"
      />
      <ScreenHeader
        rects={rects}
        paddingHorizontal={paddingHorizontal}
        titleKey="enable_tor"
        titleDomain="settingsTab"
        onBack={() => navigation.popTo('Settings', {})}
        fadeStyle={headerFadeStyle}
      />
    </GradientBackground>
  );
};

const getStyles = (screenWidth: number, screenHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    cardContainer: {
      flex: 1,
      justifyContent: 'center',
      marginTop: screenHeight * 0.05 * -1,
    },
    statusTitle: {
      textAlign: 'center',
      color: '#fff',
      fontSize: screenHeight * 0.017,
      fontFamily: 'Satoshi Variable',
      fontStyle: 'normal',
      fontWeight: '600',
      paddingBottom: screenHeight * 0.015,
    },
  });

export default Tor;
