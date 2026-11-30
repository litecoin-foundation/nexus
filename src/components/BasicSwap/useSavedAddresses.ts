import {useCallback, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';
import {savedAddresses, type SavedAddress} from '../../services/basicswap';

// Read again each time the screen shows, and by reload() after a change
export const useSavedAddresses = (
  coin: string,
): [SavedAddress[], () => void] => {
  const [list, setList] = useState<SavedAddress[]>([]);
  const reload = useCallback(() => {
    try {
      setList(coin ? savedAddresses(coin) : []);
    } catch {
      setList([]);
    }
  }, [coin]);
  useFocusEffect(reload);
  return [list, reload];
};
