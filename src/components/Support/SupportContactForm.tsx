import React, {useRef, useState} from 'react';
import {Keyboard, ScrollView, StyleSheet, Text, TextInput} from 'react-native';
import {useTranslation} from 'react-i18next';

import BlueButtonV2 from '../ButtonsV2/BlueButtonV2';
import {
  identifySupportContact,
  isValidSupportEmail,
  sendSupportMessage,
  SupportConversationClosedError,
  SupportDeliveryUnconfirmedError,
  type SupportMessage,
  type SupportSession,
} from '../../services/support';
import {SupportError, styles} from './SupportLayout';

export default function SupportContactForm({
  session,
  needsFirstMessage,
  onContinue,
}: {
  session: SupportSession;
  needsFirstMessage: boolean;
  onContinue: (session: SupportSession, firstMessage?: SupportMessage) => void;
}) {
  const {t} = useTranslation('settingsTab');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const emailInput = useRef<TextInput>(null);
  const messageInput = useRef<TextInput>(null);
  const savedProfile = useRef<{
    name: string;
    email: string;
    session: SupportSession;
  }>(undefined);
  const unconfirmed = useRef<{content: string; after: number}>(undefined);
  const submit = async () => {
    if (submitting.current) return;
    const profile = {name: name.trim(), email: email.trim()};
    const content = message.trim();
    if (!profile.name || !isValidSupportEmail(profile.email)) {
      setError('support_profile_invalid');
      return;
    }
    if (needsFirstMessage && !content) {
      setError('support_initial_message_required');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    let errorKey = 'support_profile_error';
    try {
      let currentProfile = savedProfile.current;
      if (
        currentProfile?.name !== profile.name ||
        currentProfile?.email !== profile.email
      ) {
        const result = await identifySupportContact(
          currentProfile?.session ?? session,
          profile,
        );
        if (!result.hasProfile) {
          setError('support_profile_invalid');
          return;
        }
        currentProfile = {...profile, session: result.session};
        savedProfile.current = currentProfile;
      }

      let firstMessage: SupportMessage | undefined;
      if (needsFirstMessage) {
        errorKey = 'support_start_error';
        const previous = unconfirmed.current;
        firstMessage = await sendSupportMessage(
          currentProfile.session,
          content,
          {
            retryAfter:
              previous?.content === content ? previous.after : undefined,
          },
        );
      }
      Keyboard.dismiss();
      onContinue(currentProfile.session, firstMessage);
    } catch (failure) {
      if (failure instanceof SupportDeliveryUnconfirmedError)
        unconfirmed.current = {content, after: failure.after};
      setError(
        failure instanceof SupportConversationClosedError
          ? 'support_conversation_closed'
          : errorKey,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.page}>
      <Text accessibilityRole="header" style={styles.heading}>
        {t('support_contact_heading')}
      </Text>
      {needsFirstMessage && (
        <Text style={styles.hint}>{t('support_start_instructions')}</Text>
      )}
      <Text style={styles.label}>{t('support_name')}</Text>
      <TextInput
        accessibilityLabel={t('support_name')}
        style={styles.field}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        autoComplete="name"
        maxLength={100}
        returnKeyType="next"
        onSubmitEditing={() => emailInput.current?.focus()}
        editable={!busy}
      />
      <Text style={styles.label}>{t('support_email')}</Text>
      <TextInput
        ref={emailInput}
        accessibilityLabel={t('support_email')}
        style={styles.field}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={254}
        returnKeyType={needsFirstMessage ? 'next' : 'done'}
        onSubmitEditing={
          needsFirstMessage ? () => messageInput.current?.focus() : submit
        }
        editable={!busy}
      />
      {needsFirstMessage && (
        <>
          <Text style={styles.label}>{t('support_initial_message')}</Text>
          <TextInput
            ref={messageInput}
            accessibilityLabel={t('support_initial_message')}
            style={[styles.field, form.firstMessage]}
            value={message}
            onChangeText={setMessage}
            multiline
            editable={!busy}
          />
        </>
      )}
      <Text style={styles.hint}>{t('support_contact_details')}</Text>
      {error ? <SupportError message={t(error)} /> : null}
      <BlueButtonV2
        textKey={needsFirstMessage ? 'support_start_chat' : 'support_continue'}
        textDomain="settingsTab"
        loading={busy}
        onPress={submit}
      />
    </ScrollView>
  );
}

const form = StyleSheet.create({
  firstMessage: {minHeight: 112, textAlignVertical: 'top'},
});
