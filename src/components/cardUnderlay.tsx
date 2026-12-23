import React, {createContext, useContext} from 'react';
import {SharedValue, useSharedValue} from 'react-native-reanimated';
import type {PreparedCardBackdrop} from './nativeCardBackdropTexture';

const NativeBackdropContext =
  createContext<SharedValue<PreparedCardBackdrop | null> | null>(null);

export const CardUnderlayProvider: React.FC<{children: React.ReactNode}> = ({
  children,
}) => {
  const nativeBackdrop = useSharedValue<PreparedCardBackdrop | null>(null);
  return (
    <NativeBackdropContext.Provider value={nativeBackdrop}>
      {children}
    </NativeBackdropContext.Provider>
  );
};

export const useNativeCardBackdrop = () => {
  const backdrop = useContext(NativeBackdropContext);
  if (!backdrop) {
    throw new Error('Native card backdrops require CardUnderlayProvider');
  }
  return backdrop;
};
