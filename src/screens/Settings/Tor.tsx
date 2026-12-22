import React, {useEffect, useContext, useRef, useState} from 'react';
import {ActivityIndicator, Modal, StyleSheet, View} from 'react-native';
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
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setTorEnabled} from '../../reducers/settings';
import {startLnd, stopLnd} from '../../reducers/lightning';
import {reset} from '../../navigation/NavigationService';
import {sleep} from '../../utils/poll';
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
  const [restartPhase, setRestartPhase] = useState<
    | 'stopping'
    | 'starting_tor'
    | 'stopping_tor'
    | 'starting'
    | 'tor_failed'
    | 'failed'
    | null
  >(null);
  const restartInFlight = useRef(false);
  const torSwitchInProcess = restartPhase !== null;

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
    if (restartInFlight.current) {
      return;
    }
    restartInFlight.current = true;
    let restartingWallet = false;
    try {
      // Bootstrap Tor before stopping the wallet. If Tor cannot connect,
      // the existing LND instance and its connection settings stay unchanged.
      if (!torEnabled) {
        setRestartPhase('starting_tor');
        if (!(await dispatch(setTorEnabled(true)))) {
          throw new Error('Unable to connect to Tor');
        }
      }

      restartingWallet = true;
      setRestartPhase('stopping');
      if (!(await dispatch(stopLnd()))) {
        throw new Error('Unable to stop LND');
      }
      // As in the rescan flow, allow LND to release the wallet database.
      await sleep(2000);
      if (torEnabled) {
        setRestartPhase('stopping_tor');
        if (!(await dispatch(setTorEnabled(false)))) {
          throw new Error('Unable to stop Tor');
        }
      }
      setRestartPhase('starting');
      if (!(await dispatch(startLnd()))) {
        throw new Error('Unable to start LND');
      }
      // The normal unlock flow already waits for the wallet to be RPC ready.
      reset([{name: 'AuthStack'}]);
    } catch (error) {
      console.error('Unable to restart wallet:', error);
      setRestartPhase(restartingWallet ? 'failed' : 'tor_failed');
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

      <Modal
        visible={torSwitchInProcess}
        presentationStyle="fullScreen"
        animationType="fade"
        allowSwipeDismissal={false}
        onRequestClose={() => {}}>
        <GradientBackground style={styles.restartContainer}>
          <View style={styles.restartBody} accessibilityViewIsModal>
            <TranslateText
              textKey={
                restartPhase === 'tor_failed'
                  ? 'tor_restart_tor_failed_title'
                  : restartPhase === 'failed'
                    ? 'tor_restart_failed_title'
                    : 'tor_restart_title'
              }
              domain="settingsTab"
              maxSizeInPixels={SCREEN_HEIGHT * 0.035}
              textStyle={styles.restartTitle}
              numberOfLines={3}
            />
            <TranslateText
              textKey={`tor_restart_${restartPhase}`}
              domain="settingsTab"
              maxSizeInPixels={SCREEN_HEIGHT * 0.022}
              textStyle={styles.restartSubtitle}
              numberOfLines={6}
            />
            {restartPhase === 'tor_failed' ? (
              <View style={styles.activityIndicator}>
                <WhiteButtonV2
                  textKey="ok"
                  textDomain="settingsTab"
                  onPress={() => {
                    restartInFlight.current = false;
                    setRestartPhase(null);
                  }}
                />
              </View>
            ) : restartPhase !== 'failed' ? (
              <>
                <ActivityIndicator
                  size="large"
                  color="#fff"
                  style={styles.activityIndicator}
                />
                <TranslateText
                  textKey="tor_restart_keep_open"
                  domain="settingsTab"
                  maxSizeInPixels={SCREEN_HEIGHT * 0.019}
                  textStyle={styles.warningText}
                  numberOfLines={3}
                />
              </>
            ) : null}
          </View>
        </GradientBackground>
      </Modal>
      <ScreenHeader
        rects={rects}
        paddingHorizontal={paddingHorizontal}
        titleKey="enable_tor"
        titleDomain="settingsTab"
        onBack={() => navigation.popTo('Settings', {})}
        fadeStyle={headerFadeStyle}
        interactive={!torSwitchInProcess}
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
    restartContainer: {flex: 1},
    restartBody: {
      flex: 1,
      padding: screenHeight * 0.03,
      justifyContent: 'center',
      alignItems: 'center',
    },
    restartTitle: {
      color: '#fff',
      fontFamily: 'Satoshi Variable',
      fontWeight: '700',
      fontSize: screenHeight * 0.03,
      textAlign: 'center',
    },
    restartSubtitle: {
      color: '#fff',
      fontFamily: 'Satoshi Variable',
      fontWeight: '700',
      fontSize: screenHeight * 0.02,
      textAlign: 'center',
      opacity: 0.9,
      marginTop: screenHeight * 0.04,
    },
    activityIndicator: {
      marginTop: screenHeight * 0.05,
    },
    warningText: {
      color: '#FFD700',
      fontFamily: 'Satoshi Variable',
      fontWeight: '700',
      fontSize: screenHeight * 0.019,
      textAlign: 'center',
      marginTop: screenHeight * 0.03,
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
