import {useEffect, useRef, type ComponentRef} from 'react';
import {unsetDeeplink} from '../../reducers/deeplinks';
import {useAppDispatch} from '../../store/hooks';
import type Send from './Send';

interface Props {
  uri: string;
  requested: boolean;
  displayed: boolean;
}

// A request to open Send starts a fade. Its ref becomes available only
// when the outgoing card has finished fading and Send has mounted.
export const useSendCardLink = ({uri, requested, displayed}: Props) => {
  const dispatch = useAppDispatch();
  const card = useRef<ComponentRef<typeof Send>>(null);
  const waiting = useRef('');

  useEffect(() => {
    if (!uri.startsWith('litecoin:')) {
      waiting.current = '';
      return;
    }
    if (!requested) {
      // A new link has yet to select Send. An interrupted link must never
      // populate a later, unrelated send.
      if (waiting.current === uri) {
        waiting.current = '';
        dispatch(unsetDeeplink());
      }
      return;
    }
    if (!displayed || !card.current) {
      waiting.current = uri;
      return;
    }
    waiting.current = '';
    card.current.handleURI(uri);
    dispatch(unsetDeeplink());
  }, [uri, requested, displayed, dispatch]);

  return card;
};
