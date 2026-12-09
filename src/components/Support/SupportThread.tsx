import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';

import {GLASS_BUTTON_TINT} from '../Buttons/GlassButtonSurface';
import {PRIMARY_TEXT, SECONDARY_TEXT} from '../Cells/GlassCard';
import {
  getSupportConversation,
  getSupportMessages,
  markSupportRead,
  type SupportMessage,
  type SupportSession,
} from '../../services/support';
import {supportAttachmentName} from '../../services/supportAttachments';
import SupportComposer from './SupportComposer';
import SupportLogRequest, {
  getLogRequestResponses,
  isSupportLogRequest,
} from './SupportLogRequest';
import {
  SupportError,
  SupportMarkdown,
  styles,
  useSupportLink,
} from './SupportLayout';

const MessageBubble = React.memo(function MessageBubble({
  message,
  logRequest,
}: {
  message: SupportMessage;
  logRequest?: React.ReactNode;
}) {
  const {t, i18n} = useTranslation('settingsTab');
  const openLink = useSupportLink();
  const mine = message.message_type === 0;
  const time = new Date(message.created_at * 1000);
  return (
    <View style={[chat.bubble, mine ? chat.outgoing : chat.incoming]}>
      {!mine && (
        <Text style={chat.sender}>
          {message.sender?.name || t('support_team')}
        </Text>
      )}
      {logRequest ??
        (!!message.content &&
          (mine ? (
            <Text selectable style={[chat.message, chat.white]}>
              {message.content}
            </Text>
          ) : (
            <SupportMarkdown>{message.content}</SupportMarkdown>
          )))}
      {message.attachments?.map(attachment => {
        const url = attachment.data_url;
        if (!url) return null;
        const name = supportAttachmentName(url) || t('support_attachment');
        const preview = attachment.thumb_url || url;
        return (
          <Pressable
            key={attachment.id}
            accessibilityRole="link"
            accessibilityLabel={name}
            onPress={() => openLink(url)}>
            {attachment.file_type === 'image' &&
              preview.startsWith('https://') && (
                <Image
                  source={{uri: preview}}
                  style={chat.preview}
                  resizeMode="contain"
                />
              )}
            <Text style={[styles.link, mine && chat.white]} numberOfLines={2}>
              {name}
            </Text>
          </Pressable>
        );
      })}
      <Text style={[chat.time, mine && chat.white]}>
        {time.toLocaleDateString(i18n.language, {
          month: 'short',
          day: 'numeric',
        })}
        {' · '}
        {time.toLocaleTimeString(i18n.language, {
          hour: 'numeric',
          minute: '2-digit',
        })}
      </Text>
    </View>
  );
});

export default function SupportThread({
  session,
  initiallyResolved,
  firstMessage,
}: {
  session: SupportSession;
  initiallyResolved: boolean;
  firstMessage?: SupportMessage;
}) {
  const {t} = useTranslation('settingsTab');
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background',
  );
  const [messages, setMessages] = useState<SupportMessage[]>(() =>
    firstMessage ? [firstMessage] : [],
  );
  const [resolved, setResolved] = useState(initiallyResolved);
  const [allowResolvedReplies, setAllowResolvedReplies] = useState(
    session.allowMessagesAfterResolved,
  );
  const closed = resolved && !allowResolvedReplies;
  const logResponses = useMemo(
    () => getLogRequestResponses(messages),
    [messages],
  );
  const [loaded, setLoaded] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const newestRead = useRef<number>(undefined);
  const oldestRead = useRef<number>(undefined);
  const list = useRef<FlatList<SupportMessage>>(null);
  const merge = useCallback((page: SupportMessage[]) => {
    if (!page.length) return;
    setMessages(previous => {
      const byId = new Map(previous.map(m => [m.id, m]));
      for (const message of page) {
        if (
          !message.private &&
          message.message_type !== 2 &&
          (message.content || message.attachments?.length)
        )
          byId.set(message.id, message);
      }
      return [...byId.values()].sort((a, b) => b.id - a.id);
    });
  }, []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state =>
      setForeground(state === 'active'),
    );
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!focused || !foreground) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const sync = async () => {
      let delay = 4000;
      try {
        const after = newestRead.current;
        const [page, conversation] = await Promise.all([
          getSupportMessages(
            session,
            after === undefined ? undefined : {after},
          ),
          allowResolvedReplies
            ? undefined
            : getSupportConversation(session).catch(() => undefined),
        ]);
        if (!active) return;
        if (conversation !== undefined)
          setResolved(conversation?.status === 'resolved');
        if (after === undefined) {
          setHasOlder(page.length >= 20);
          oldestRead.current = page[0]?.id;
        }
        newestRead.current = Math.max(after ?? 0, ...page.map(m => m.id));
        if (after !== undefined && page.length >= 100) delay = 0;
        merge(page);
        setLoaded(true);
        setReadFailed(false);
        if (page.length) markSupportRead(session).catch(() => {});
      } catch {
        if (active) setReadFailed(true);
      } finally {
        if (active) timer = setTimeout(sync, delay);
      }
    };
    sync();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [session, focused, foreground, refresh, merge, allowResolvedReplies]);
  const loadOlder = async () => {
    const before = oldestRead.current;
    if (!before || loadingOlder) return;
    setLoadingOlder(true);
    setOlderFailed(false);
    try {
      const page = await getSupportMessages(session, {before});
      merge(page);
      oldestRead.current = page[0]?.id;
      setHasOlder(page.length >= 20);
    } catch {
      setOlderFailed(true);
    } finally {
      setLoadingOlder(false);
    }
  };
  const onSent = (message: SupportMessage) => {
    merge([message]);
    list.current?.scrollToOffset({offset: 0, animated: true});
  };
  const onClosed = () => {
    setAllowResolvedReplies(false);
    setResolved(true);
  };
  return (
    <>
      {!loaded && !readFailed && (
        <ActivityIndicator style={styles.notice} color={GLASS_BUTTON_TINT} />
      )}
      {readFailed && (
        <SupportError
          message={t('support_history_error')}
          retry={() => setRefresh(n => n + 1)}
        />
      )}
      <FlatList
        ref={list}
        inverted
        style={styles.content}
        data={messages}
        keyExtractor={item => String(item.id)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={chat.history}
        renderItem={({item}) => (
          <MessageBubble
            message={item}
            logRequest={
              isSupportLogRequest(item) ? (
                <SupportLogRequest
                  requestId={item.id}
                  session={session}
                  response={logResponses.get(item.id)}
                  closed={closed}
                  onClosed={onClosed}
                  onSent={onSent}
                />
              ) : undefined
            }
          />
        )}
        ListEmptyComponent={
          loaded ? (
            <Text style={[styles.hint, chat.empty]}>
              {t('support_first_message')}
            </Text>
          ) : null
        }
        ListFooterComponent={
          hasOlder ? (
            <Pressable
              accessibilityRole="button"
              disabled={loadingOlder}
              style={styles.notice}
              onPress={loadOlder}>
              {loadingOlder ? (
                <ActivityIndicator color={GLASS_BUTTON_TINT} />
              ) : (
                <Text style={styles.link}>
                  {t(olderFailed ? 'support_retry_older' : 'support_older')}
                </Text>
              )}
            </Pressable>
          ) : null
        }
      />
      {closed && <SupportError message={t('support_conversation_closed')} />}
      <SupportComposer
        session={session}
        ready={loaded && !closed}
        onClosed={onClosed}
        onSent={onSent}
      />
    </>
  );
}

const chat = StyleSheet.create({
  history: {padding: 16, gap: 10},
  bubble: {
    maxWidth: '86%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 3,
    borderRadius: 18,
  },
  outgoing: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 5,
    backgroundColor: GLASS_BUTTON_TINT,
  },
  incoming: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 5,
    backgroundColor: '#fff',
  },
  message: {
    fontFamily: 'Satoshi Variable',
    fontSize: 16,
    lineHeight: 22,
    color: PRIMARY_TEXT,
  },
  sender: {
    fontFamily: 'Satoshi Variable',
    fontSize: 13,
    fontWeight: '700',
    color: GLASS_BUTTON_TINT,
  },
  time: {
    fontFamily: 'Satoshi Variable',
    fontSize: 11,
    color: SECONDARY_TEXT,
    alignSelf: 'flex-end',
  },
  white: {color: '#fff'},
  empty: {textAlign: 'center'},
  preview: {
    width: 176,
    maxWidth: '100%',
    height: 120,
    borderRadius: 10,
    marginVertical: 4,
  },
});
