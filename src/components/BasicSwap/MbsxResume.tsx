import {useEffect} from 'react';

import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {isRunning, resumeIfNeeded} from '../../services/basicswap';
import {lndUp} from '../../services/basicswap/leases';
import {notifySwapProblem} from '../../services/basicswap/notify';
import {setError, setRunning} from '../../reducers/basicswap';

/**
 * Brings the core back up at launch when a swap is still running.
 *
 * Renders nothing. Waits for lnd rather than for mount: starting the core needs
 * the seed for its main extkey and lnd for the signing and balance callbacks.
 */
const MbsxResume = () => {
  const dispatch = useAppDispatch();
  const walletState = useAppSelector(state => state.lightning.walletState);

  useEffect(() => {
    let left = false;
    lndUp()
      .then(up => (up && !left ? resumeIfNeeded() : false))
      .then(resumed => {
        // WalletState can advance again while the start we initiated is pending.
        if (resumed && isRunning()) {
          dispatch(setRunning(true));
        }
      })
      .catch((error: Error) => {
        // A swap with running timelocks has nothing watching it now, and a
        // stripped console.warn would say so to nobody.
        dispatch(setError(`Swaps did not resume: ${error.message}`));
        notifySwapProblem(`Swaps did not resume: ${error.message}`);
      });
    return () => {
      left = true;
    };
  }, [walletState, dispatch]);

  return null;
};

export default MbsxResume;
