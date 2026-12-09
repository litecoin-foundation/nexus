import React, {useRef, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useTranslation} from 'react-i18next';

import {GLASS_BUTTON_TINT} from '../Buttons/GlassButtonSurface';
import {
  sendSupportMessage,
  SUPPORT_LOG_DECLINED,
  SupportConversationClosedError,
  SupportFileError,
  supportLogResponse,
  type SupportMessage,
  type SupportSession,
} from '../../services/support';
import {
  discardSupportFile,
  prepareSupportLog,
  type SupportFile,
} from '../../services/supportAttachments';
import {styles} from './SupportLayout';

const LOG_REQUEST = 'REQUEST_LND_LOG';
type LogResponse = 'shared' | 'declined';

export function isSupportLogRequest(message: SupportMessage) {
  return (
    message.message_type === 1 &&
    message.sender?.type === 'user' &&
    !message.private &&
    !message.attachments?.length &&
    message.content === LOG_REQUEST
  );
}

export function getLogRequestResponses(messages: SupportMessage[]) {
  const responses = new Map<number, LogResponse>();
  for (const message of messages) {
    const requestId = message.content_attributes?.in_reply_to;
    const response = supportLogResponse(message);
    if (requestId && response) responses.set(requestId, response);
  }
  return responses;
}

export default function SupportLogRequest({
  requestId,
  session,
  response,
  closed,
  onClosed,
  onSent,
}: {
  requestId: number;
  session: SupportSession;
  response?: LogResponse;
  closed: boolean;
  onClosed: () => void;
  onSent: (message: SupportMessage) => void;
}) {
  const {t} = useTranslation('settingsTab');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const respond = async (choice: LogResponse) => {
    if (closed || response || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError('');
    let file: SupportFile | undefined;
    try {
      if (choice === 'shared') {
        try {
          file = await prepareSupportLog();
        } catch {
          setError('support_log_unavailable');
          return;
        }
      }
      const sent = await sendSupportMessage(
        session,
        choice === 'declined' ? SUPPORT_LOG_DECLINED : '',
        {file, replyTo: requestId},
      );
      onSent(sent);
    } catch (failure) {
      if (failure instanceof SupportConversationClosedError) onClosed();
      else
        setError(
          failure instanceof SupportFileError
            ? `support_file_${failure.reason}`
            : 'support_log_response_error',
        );
    } finally {
      if (file) discardSupportFile(file);
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    <View style={request.body}>
      <Text style={styles.hint}>{t('support_log_requested')}</Text>
      {response ? (
        <Text style={styles.label}>
          {t(
            response === 'shared'
              ? 'support_logs_shared'
              : 'support_logs_declined',
          )}
        </Text>
      ) : closed ? null : (
        <View style={request.actions}>
          <Pressable
            accessibilityRole="button"
            disabled={sending}
            style={[request.action, request.share]}
            onPress={() => respond('shared')}>
            <Text style={[styles.link, request.shareLabel]}>
              {t('support_share_logs')}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={sending}
            style={[request.action, request.decline]}
            onPress={() => respond('declined')}>
            <Text style={styles.link}>{t('support_decline_logs')}</Text>
          </Pressable>
          {sending && (
            <ActivityIndicator size="small" color={GLASS_BUTTON_TINT} />
          )}
        </View>
      )}
      {!response && !!error && (
        <Text accessibilityRole="alert" style={styles.hint}>
          {t(error, {size: session.uploadLimitMB})}
        </Text>
      )}
    </View>
  );
}

const request = StyleSheet.create({
  body: {gap: 8, paddingVertical: 4},
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  action: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  share: {backgroundColor: GLASS_BUTTON_TINT},
  shareLabel: {color: '#fff'},
  decline: {backgroundColor: '#F2F6FA'},
});
