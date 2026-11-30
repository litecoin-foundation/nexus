import React, {useEffect, useState} from 'react';
import {Text, View} from 'react-native';

import {useAppSelector} from '../../store/hooks';
import {getInfo, onMessage} from '../../services/basicswap';
import {swapCards} from '../../theme/basicswap/swapCards';

export const useSwapRecovery = (): number | null => {
  const running = useAppSelector(state => state.mbsx.running);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!running) {
      setCount(null);
      return;
    }
    const poll = () => {
      const recovery = getInfo()?.swap_recovery;
      setCount(recovery ? Number(recovery.count) : null);
    };
    poll();
    const timer = setInterval(poll, 2000);
    const subscription = onMessage(poll);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [running]);

  return count;
};

export const recoveryText = (count: number, listed: number) =>
  listed > 0 && count > 0
    ? `Recovering ${count} more swap${count === 1 ? '' : 's'}`
    : 'Recovering swaps from before the restore';

const RecoveryCard: React.FC<{count: number; listed: number}> = ({
  count,
  listed,
}) => (
  <View testID="mbsx-swap-recovery" style={swapCards.card}>
    <Text style={swapCards.note}>{recoveryText(count, listed)}</Text>
  </View>
);

export default RecoveryCard;
