import React, {forwardRef, useId} from 'react';
import {Platform, TextInput, type TextInputProps} from 'react-native';

import SwapKeyboardAccessory from './SwapKeyboardAccessory';

type Props = Omit<TextInputProps, 'inputAccessoryViewID'>;

const SwapTextInput = forwardRef<TextInput, Props>((props, ref) => {
  // Fabric binds an accessory to the first input matching its native ID.
  const accessoryId = useId();
  return (
    <>
      <TextInput
        {...props}
        ref={ref}
        inputAccessoryViewID={Platform.OS === 'ios' ? accessoryId : undefined}
      />
      {Platform.OS === 'ios' ? (
        <SwapKeyboardAccessory nativeID={accessoryId} />
      ) : null}
    </>
  );
});

SwapTextInput.displayName = 'SwapTextInput';

export default SwapTextInput;
