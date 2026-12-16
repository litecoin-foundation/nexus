import React, {useContext, useMemo, useRef} from 'react';
import {ScrollView, TextInput, View} from 'react-native';
import {ScreenSizeContext} from '../../context/screenSize';
import {getMbsxStyles} from '../../theme/basicswap';

// Settings and detail forms resize when their footer or keyboard appears.
// Keep the focused field in the remaining viewport, even on a short screen.
const SwapFields = ({children}: React.PropsWithChildren) => {
  const {height} = useContext(ScreenSizeContext);
  const contentStyle = useMemo(() => getMbsxStyles(height).scroll, [height]);
  const scroll = useRef<ScrollView>(null);
  const content = useRef<View>(null!);
  const viewport = useRef(0);
  const offset = useRef(0);

  const revealInput = () => {
    const input = TextInput.State.currentlyFocusedInput();
    if (!input || !content.current || !viewport.current) return;
    input.measureLayout(
      content.current,
      (_x, y, _width, h) => {
        if (input !== TextInput.State.currentlyFocusedInput()) return;
        const top = Math.max(0, y - 12);
        const bottom = Math.min(top, y + h + 12 - viewport.current);
        if (top < offset.current) {
          scroll.current?.scrollTo({y: top, animated: true});
        } else if (bottom > offset.current) {
          scroll.current?.scrollTo({y: bottom, animated: true});
        }
      },
      () => {},
    );
  };

  return (
    <ScrollView
      testID="mbsx-fields"
      ref={scroll}
      innerViewRef={content}
      contentContainerStyle={contentStyle}
      keyboardShouldPersistTaps="handled"
      onScroll={event => {
        offset.current = event.nativeEvent.contentOffset.y;
      }}
      onFocus={revealInput}
      onLayout={event => {
        viewport.current = event.nativeEvent.layout.height;
        revealInput();
      }}>
      {children}
    </ScrollView>
  );
};

export default SwapFields;
