import React, {useCallback, useLayoutEffect, useRef, useState} from 'react';
import {Modal, StyleSheet, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';

import PinModalContent from '../Modals/PinModalContent';

type Challenge = {finish: (approved: boolean) => void};

// Each PIN/biometric result belongs to the transaction shown when the pad opened.
export const useSwapAuthorization = (terms: string) => {
  const pending = useRef<Challenge | null>(null);
  const focused = useRef(false);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const cancel = useCallback(() => {
    pending.current?.finish(false);
  }, []);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        cancel();
      };
    }, [cancel]),
  );
  useLayoutEffect(() => cancel, [cancel, terms]);

  const authorize = (): Promise<boolean> => {
    if (!focused.current || pending.current) {
      return Promise.resolve(false);
    }
    return new Promise(resolve => {
      const next: Challenge = {
        finish: approved => {
          if (pending.current !== next) {
            return;
          }
          pending.current = null;
          setChallenge(null);
          resolve(approved);
        },
      };
      pending.current = next;
      setChallenge(next);
    });
  };

  const prompt = challenge ? (
    <Modal transparent visible onRequestClose={() => challenge.finish(false)}>
      <View style={styles.backdrop}>
        <PinModalContent
          cardTranslateAnim={undefined}
          close={() => challenge.finish(false)}
          handleValidationFailure={() => challenge.finish(false)}
          handleValidationSuccess={() => challenge.finish(true)}
        />
      </View>
    </Modal>
  ) : null;
  return {authorize, prompt};
};

const styles = StyleSheet.create({
  backdrop: {flex: 1, backgroundColor: 'rgba(19,58,138,0.6)'},
});
