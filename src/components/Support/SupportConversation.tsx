import React, {useEffect, useState} from 'react';
import {ActivityIndicator} from 'react-native';
import {useTranslation} from 'react-i18next';

import {GLASS_BUTTON_TINT} from '../Buttons/GlassButtonSurface';
import {openSupportChat, type SupportMessage} from '../../services/support';
import SupportContactForm from './SupportContactForm';
import {SupportError, styles} from './SupportLayout';
import SupportThread from './SupportThread';

export default function SupportConversation({
  userId,
  language,
}: {
  userId: string;
  language: string;
}) {
  const {t} = useTranslation('settingsTab');
  const [connection, setConnection] =
    useState<Awaited<ReturnType<typeof openSupportChat>>>();
  const [firstMessage, setFirstMessage] = useState<SupportMessage>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    openSupportChat(userId, language).then(
      result => {
        if (active) setConnection(result);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [userId, language, attempt]);
  if (failed)
    return (
      <SupportError
        message={t('support_connect_error')}
        retry={() => setAttempt(n => n + 1)}
      />
    );
  if (!connection)
    return (
      <ActivityIndicator style={styles.notice} color={GLASS_BUTTON_TINT} />
    );
  if (connection.needsProfile)
    return (
      <SupportContactForm
        session={connection.session}
        needsFirstMessage={connection.needsFirstMessage}
        onContinue={(session, sent) => {
          setFirstMessage(sent);
          setConnection({
            ...connection,
            session,
            needsProfile: false,
            needsFirstMessage: false,
          });
        }}
      />
    );
  return (
    <SupportThread
      session={connection.session}
      initiallyResolved={connection.resolved}
      firstMessage={firstMessage}
    />
  );
}
