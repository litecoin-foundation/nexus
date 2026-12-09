import React from 'react';
import {
  KeyboardAvoidingView,
  KeyboardProvider,
} from 'react-native-keyboard-controller';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import SupportConversation from '../../components/Support/SupportConversation';
import {SupportLayout, styles} from '../../components/Support/SupportLayout';
import {useAppSelector} from '../../store/hooks';

export default function SupportChat() {
  const userId = useAppSelector(state => state.onboarding.uniqueId);
  const languageCode = useAppSelector(state => state.settings.languageCode);
  const {bottom} = useSafeAreaInsets();
  return (
    <KeyboardProvider preload={false}>
      <KeyboardAvoidingView
        style={styles.content}
        behavior="padding"
        keyboardVerticalOffset={-bottom}>
        <SupportLayout titleKey="support_chat_title">
          <SupportConversation
            key={`${userId}/${languageCode}`}
            userId={userId}
            language={languageCode}
          />
        </SupportLayout>
      </KeyboardAvoidingView>
    </KeyboardProvider>
  );
}
