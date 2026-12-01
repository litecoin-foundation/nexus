import {useEffect} from 'react';
import {AppState} from 'react-native';
import notifee from '@notifee/react-native';

import {navigationRef} from '../../navigation/NavigationService';
import {
  consumeSwapNotification,
  handleSwapNotificationPress,
  onSwapNotificationSaved,
  saveSwapNotification,
} from '../../services/basicswap/notificationPress';

const openSwap = (swapId: string) => {
  (
    navigationRef.navigate as (
      name: string,
      params?: Record<string, unknown>,
    ) => void
  )('NewWalletStack', {
    screen: 'Main',
    params: {
      screen: 'NexusSwap',
      params: {
        screen: 'SwapDetail',
        params: {swapId},
        initial: false,
      },
    },
  });
};

const walletIsOpen = () => {
  if (!navigationRef.isReady()) {
    return false;
  }
  const root = navigationRef.getRootState();
  return root?.routes[root.index ?? 0]?.name === 'NewWalletStack';
};

const MbsxNotificationOpen = () => {
  useEffect(() => {
    let mounted = true;
    let waitingForWallet = false;
    const onError = (error: unknown) =>
      console.warn('Could not open the swap notification', error);
    const flush = () => {
      consumeSwapNotification(swapId => {
        if (!mounted || AppState.currentState !== 'active' || !walletIsOpen()) {
          waitingForWallet = true;
          return false;
        }
        waitingForWallet = false;
        const current = navigationRef.getCurrentRoute() as
          | {name: string; params?: {swapId?: string}}
          | undefined;
        if (
          current?.name !== 'SwapDetail' ||
          current.params?.swapId !== swapId
        ) {
          openSwap(swapId);
        }
        return true;
      }).catch(onError);
    };

    const unsubscribeSaved = onSwapNotificationSaved(flush);
    const unsubscribePress = notifee.onForegroundEvent(event =>
      handleSwapNotificationPress(event).catch(onError),
    );
    const unsubscribeState = navigationRef.addListener('state', () => {
      if (waitingForWallet) {
        flush();
      }
    });
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') {
        flush();
      }
    });
    notifee
      .getInitialNotification()
      .then(initial => saveSwapNotification(initial?.notification.data?.swapId))
      .catch(onError);
    flush();

    return () => {
      mounted = false;
      unsubscribeSaved();
      unsubscribePress();
      unsubscribeState();
      appState.remove();
    };
  }, []);

  return null;
};

export default MbsxNotificationOpen;
