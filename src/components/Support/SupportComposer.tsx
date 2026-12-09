import React, {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {useTranslation} from 'react-i18next';
import Animated, {FadeInDown} from 'react-native-reanimated';
import Svg, {Path} from 'react-native-svg';

import {GLASS_BUTTON_TINT} from '../Buttons/GlassButtonSurface';
import {PRIMARY_TEXT, SECONDARY_TEXT} from '../Cells/GlassCard';
import {
  sendSupportMessage,
  SupportConversationClosedError,
  SupportDeliveryUnconfirmedError,
  SupportFileError,
  type SupportMessage,
  type SupportSession,
} from '../../services/support';
import {
  discardSupportFile,
  pickSupportFile,
  type SupportFile,
} from '../../services/supportAttachments';
import {styles, SupportError} from './SupportLayout';

type Action = 'photo' | 'file' | 'send';
type UnconfirmedDraft = {content: string; file?: SupportFile; after: number};
const attachmentSources = ['photo', 'file'] as const;
const menuEntrance = FadeInDown.duration(160);

export default function SupportComposer({
  session,
  ready,
  onClosed,
  onSent,
}: {
  session: SupportSession;
  ready: boolean;
  onClosed: () => void;
  onSent: (message: SupportMessage) => void;
}) {
  const {t} = useTranslation('settingsTab');
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<SupportFile>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState<Action>();
  const [error, setError] = useState('');
  const active = useRef<Promise<void> | null>(null);
  const input = useRef<TextInput>(null);
  const unconfirmed = useRef<UnconfirmedDraft>(undefined);
  const copies = useRef(new Set<SupportFile>()).current;

  const release = (file?: SupportFile) => {
    if (file && copies.delete(file)) discardSupportFile(file);
  };
  useEffect(
    () => () => {
      // A native picker or upload may still be using its cache copy on exit.
      const cleanup = () => {
        copies.forEach(file => discardSupportFile(file));
        copies.clear();
      };
      if (active.current) active.current.then(cleanup);
      else cleanup();
    },
    [copies],
  );

  const run = (action: Action, work: () => Promise<void>) => {
    if (!ready || active.current) return;
    setMenuOpen(false);
    setBusy(action);
    setError('');
    active.current = work()
      .catch(failure => {
        if (failure instanceof SupportConversationClosedError) {
          onClosed();
        } else if (failure instanceof SupportFileError) {
          setError(`support_file_${failure.reason}`);
        } else if (action === 'send') setError('support_send_error');
        else setError('support_pick_error');
      })
      .finally(() => {
        active.current = null;
        setBusy(undefined);
      });
  };
  const pick = (source: 'file' | 'photo') =>
    run(source, async () => {
      const next = await pickSupportFile(source);
      if (!next) return;
      release(attachment);
      copies.add(next);
      setAttachment(next);
    });
  const send = () =>
    run('send', async () => {
      const content = draft.trim();
      if (!content && !attachment) return;
      input.current?.focus();
      const previous = unconfirmed.current;
      const retryAfter =
        previous?.content === content && previous.file === attachment
          ? previous.after
          : undefined;
      try {
        const message = await sendSupportMessage(session, content, {
          file: attachment,
          retryAfter,
        });
        release(attachment);
        unconfirmed.current = undefined;
        setDraft(current => (current === draft ? '' : current));
        setAttachment(undefined);
        onSent(message);
      } catch (failure) {
        if (failure instanceof SupportDeliveryUnconfirmedError) {
          unconfirmed.current = {
            content,
            file: attachment,
            after: failure.after,
          };
        }
        throw failure;
      }
    });
  const disabled = !ready || !!busy;
  const sendDisabled = disabled || (!draft.trim() && !attachment);
  return (
    <View style={composer.container}>
      {!!error && (
        <SupportError message={t(error, {size: session.uploadLimitMB})} />
      )}
      {attachment && (
        <View style={composer.selection}>
          {attachment.type.startsWith('image/') && (
            <Image source={{uri: attachment.uri}} style={composer.thumbnail} />
          )}
          <Text style={[styles.label, composer.filename]} numberOfLines={1}>
            {attachment.name}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={!!busy}
            hitSlop={6}
            onPress={() => {
              if (active.current) return;
              release(attachment);
              setAttachment(undefined);
              setError('');
            }}>
            <Text style={styles.link}>{t('support_remove_file')}</Text>
          </Pressable>
        </View>
      )}
      <View style={composer.row}>
        <View style={composer.fieldColumn}>
          {menuOpen && (
            <Animated.View entering={menuEntrance} style={composer.menu}>
              {attachmentSources.map(source => (
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled}
                  key={source}
                  style={composer.menuAction}
                  onPress={() => pick(source)}>
                  <Text style={styles.link}>{t(`support_add_${source}`)}</Text>
                </Pressable>
              ))}
            </Animated.View>
          )}
          <View style={composer.field}>
            <TextInput
              ref={input}
              multiline
              value={draft}
              onChangeText={setDraft}
              onFocus={() => setMenuOpen(false)}
              style={composer.input}
              placeholderTextColor={SECONDARY_TEXT}
              placeholder={t('support_message')}
              accessibilityLabel={t('support_message')}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('support_add_attachment')}
              accessibilityState={{expanded: menuOpen}}
              disabled={disabled}
              hitSlop={6}
              style={[composer.paperclip, disabled && composer.disabled]}
              onPress={() => setMenuOpen(open => !open)}>
              <Svg
                width={20}
                height={20}
                viewBox="0 0 24 24"
                accessible={false}>
                <Path
                  d="M20.4 10.9 11 20.3a5 5 0 0 1-7.1-7.1L14 3.1a3.4 3.4 0 0 1 4.8 4.8l-9.9 9.9a1.7 1.7 0 0 1-2.4-2.4l8.6-8.6"
                  stroke={SECONDARY_TEXT}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            </Pressable>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('main:send')}
          disabled={sendDisabled}
          style={[composer.send, sendDisabled && composer.disabled]}
          onPress={send}>
          {busy === 'send' ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={composer.sendText}>{t('main:send')}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const composer = StyleSheet.create({
  container: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: '#D9E0E7',
  },
  selection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#fff',
    borderRadius: 14,
  },
  thumbnail: {width: 40, height: 40, borderRadius: 8},
  filename: {flex: 1},
  row: {flexDirection: 'row', alignItems: 'flex-end', gap: 8},
  fieldColumn: {flex: 1, minWidth: 0, gap: 6},
  menu: {
    alignSelf: 'flex-end',
    minWidth: 144,
    maxWidth: '100%',
    padding: 4,
    borderRadius: 16,
    backgroundColor: '#fff',
  },
  menuAction: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    paddingVertical: 6,
    paddingLeft: 14,
    paddingRight: 6,
    borderRadius: 24,
    backgroundColor: '#fff',
  },
  input: {
    flex: 1,
    minHeight: 36,
    maxHeight: 116,
    paddingHorizontal: 0,
    paddingVertical: 7,
    fontFamily: 'Satoshi Variable',
    fontSize: 16,
    color: PRIMARY_TEXT,
  },
  paperclip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBEFF3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  send: {
    backgroundColor: GLASS_BUTTON_TINT,
    minHeight: 48,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: {
    fontFamily: 'Satoshi Variable',
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
  disabled: {opacity: 0.45},
});
