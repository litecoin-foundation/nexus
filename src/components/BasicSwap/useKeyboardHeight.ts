import {useEffect, useState} from 'react';
import {Dimensions, Keyboard, Platform} from 'react-native';

export const useKeyboardHeight = (animate = false): number => {
  const [height, setHeight] = useState(() => Keyboard.metrics()?.height ?? 0);
  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, event => {
      if (animate) Keyboard.scheduleLayoutAnimation(event);
      const frame = event.endCoordinates;
      setHeight(
        Platform.OS === 'ios'
          ? Math.max(
              0,
              Math.min(
                frame.height,
                Dimensions.get('window').height - frame.screenY,
              ),
            )
          : frame.height,
      );
    });
    const hide = Keyboard.addListener(hideEvent, event => {
      if (animate) Keyboard.scheduleLayoutAnimation(event);
      setHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [animate]);
  return height;
};
