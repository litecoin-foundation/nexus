import type {Event} from '@notifee/react-native';
import {EventType} from '@notifee/react-native';
import * as RNFS from '@dr.pogodin/react-native-fs';

import {MBSX_DATA_DIR} from './config';

const pendingPath = `${MBSX_DATA_DIR}/pending-notification`;
let fileOperation = Promise.resolve();
let onPressSaved: (() => void) | undefined;

// Android delivers a tap to a headless task while the wallet UI may be resuming.
// Serialize the read/open/remove with writes so consuming one tap cannot erase the next.
const withPendingFile = (operation: () => Promise<void>) => {
  const result = fileOperation.then(operation);
  fileOperation = result.catch(() => {});
  return result;
};

export const onSwapNotificationSaved = (listener: () => void) => {
  onPressSaved = listener;
  return () => {
    onPressSaved = undefined;
  };
};

export const saveSwapNotification = async (swapId: unknown) => {
  if (typeof swapId !== 'string' || !swapId) {
    return;
  }
  await withPendingFile(async () => {
    // A notification for a wiped wallet must not recreate its swap directory.
    if (await RNFS.exists(MBSX_DATA_DIR)) {
      await RNFS.writeFile(pendingPath, swapId, 'utf8');
    }
  });
  onPressSaved?.();
};

export const handleSwapNotificationPress = async ({type, detail}: Event) => {
  if (type === EventType.PRESS) {
    await saveSwapNotification(detail.notification?.data?.swapId);
  }
};

export const consumeSwapNotification = (open: (swapId: string) => boolean) =>
  withPendingFile(async () => {
    if (await RNFS.exists(pendingPath)) {
      const swapId = await RNFS.readFile(pendingPath, 'utf8');
      if (!swapId || open(swapId)) {
        await RNFS.unlink(pendingPath);
      }
    }
  });
