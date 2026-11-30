import {useCallback, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {useAppSelector} from '../../store/hooks';
import {savedAddresses, type SavedAddress} from '../../services/basicswap';

// Read again each time the screen shows, and by reload() after a change
export const useSavedAddresses = (
  coin: string,
): [SavedAddress[], () => void] => {
  const running = useAppSelector(state => state.mbsx.running);
  const [book, setBook] = useState<{coin: string; addresses: SavedAddress[]}>();
  const reload = useCallback(() => {
    try {
      // Opening the native address book before setup creates an ownerless db.
      setBook({coin, addresses: running && coin ? savedAddresses(coin) : []});
    } catch {
      setBook({coin, addresses: []});
    }
  }, [coin, running]);
  useFocusEffect(reload);
  return [book?.coin === coin ? book.addresses : [], reload];
};
