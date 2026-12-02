import {useCallback, useEffect, useRef, useState} from 'react';

import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {
  firstStartDue,
  getInfo,
  onBridgeState,
  onMessage,
  onStartup,
  reconcileNow,
  mountSection,
  start,
  startAutoRemover,
} from '../../services/basicswap';
import {consentDue} from '../../services/basicswap/consent';
import {startRateFetcher} from '../../services/basicswap/rates';
import {
  pushMessage,
  setConnected,
  setConsentDue,
  setError,
  setFirstStart,
  setRunning,
  setStartupStep,
  setTorApplied,
} from '../../reducers/basicswap';

export const useSwapSession = () => {
  const [checkedConsent, setCheckedConsent] = useState(false);
  const retryRef = useRef<() => void>(() => {});
  const retry = useCallback(() => retryRef.current(), []);
  const dispatch = useAppDispatch();
  // Read at mount only: a change while mounted would run leave() and start()
  // back to back, and start() would see the core still up and do nothing.
  const torEnabled = useAppSelector(state => state.settings.torEnabled);
  const torRef = useRef(torEnabled);
  torRef.current = torEnabled;
  const running = useAppSelector(state => state.mbsx.running);

  useEffect(() => {
    const subscription = onStartup(step => dispatch(setStartupStep(step)));
    return () => subscription.remove();
  }, [dispatch]);

  useEffect(() => {
    let left = false;
    const unmountSection = mountSection();

    const begin = async () => {
      setCheckedConsent(false);
      const tor = torRef.current;
      dispatch(setError(null));
      dispatch(setStartupStep(null));
      dispatch(setTorApplied(null));
      dispatch(setFirstStart(null));
      const needsConsent = await consentDue(tor === true).catch(() => true);
      if (left) {
        return;
      }
      dispatch(setConsentDue(needsConsent));
      if (needsConsent) {
        setCheckedConsent(true);
        return;
      }
      const due = await firstStartDue();
      if (left) {
        return;
      }
      setCheckedConsent(true);
      if (due) {
        dispatch(setFirstStart(due));
        return;
      }
      await start(tor);
      if (!left) {
        dispatch(setTorApplied(tor));
        dispatch(setRunning(true));
        // A wake may have ended a swap with LND down.
        await reconcileNow();
      }
    };
    const run = () => {
      begin().catch((error: Error) => {
        if (!left) {
          setCheckedConsent(true);
          dispatch(setError(error.message));
        }
      });
    };
    retryRef.current = run;
    run();

    return () => {
      retryRef.current = () => {};
      left = true;
      unmountSection()
        .then(stopped => {
          if (stopped) {
            dispatch(setRunning(false));
          }
        })
        .catch(error =>
          console.warn('Could not close the swap section', error),
        );
    };
  }, [dispatch]);

  useEffect(() => {
    const subscription = onMessage((payload: {type: string; data: string}) => {
      if (payload.type === 'event') {
        try {
          if (JSON.parse(payload.data).visible === false) {
            return;
          }
        } catch {
          // Unreadable, so shown.
        }
      }
      dispatch(pushMessage(String(payload.data)));
    });
    return () => subscription.remove();
  }, [dispatch]);

  useEffect(
    () => startRateFetcher(dispatch, () => torRef.current === true),
    [dispatch],
  );

  useEffect(() => (running ? startAutoRemover() : undefined), [running]);

  // Seeded first: the event fires only on a change, never on the current state.
  useEffect(() => {
    dispatch(setConnected(getInfo()?.connected === true));
    const subscription = onBridgeState((connected: boolean) =>
      dispatch(setConnected(connected)),
    );
    return () => subscription.remove();
  }, [dispatch]);

  return {checkedConsent, retry};
};
