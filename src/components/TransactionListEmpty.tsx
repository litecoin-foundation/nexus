import React, {useContext} from 'react';
import {View} from 'react-native';

import ListEmptyMessage from './ListEmptyMessage';
import SkeletonTransactionCell from './Cells/SkeletonTransactionCell';
import {useAppSelector} from '../store/hooks';
import {syncStatusSelector} from '../reducers/info';

import {ScreenSizeContext} from '../context/screenSize';

const TransactionListEmpty: React.FC = () => {
  const synced = useAppSelector(state => syncStatusSelector(state));
  const recoveryMode = useAppSelector(state => state.info.recoveryMode);
  const {height} = useContext(ScreenSizeContext);

  if (synced && !recoveryMode) {
    return <ListEmptyMessage textKey="empty_transactions" domain="main" />;
  }

  return (
    <View style={{marginTop: height * 0.017}}>
      <SkeletonTransactionCell isFirst />
      <SkeletonTransactionCell />
      <SkeletonTransactionCell />
      <SkeletonTransactionCell />
      <SkeletonTransactionCell />
      <SkeletonTransactionCell />
      <SkeletonTransactionCell />
      <SkeletonTransactionCell />
    </View>
  );
};

export default TransactionListEmpty;
