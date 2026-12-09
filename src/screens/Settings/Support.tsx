import React, {useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {StackScreenProps} from '@react-navigation/stack';
import {useTranslation} from 'react-i18next';

import {GLASS_BUTTON_TINT} from '../../components/Buttons/GlassButtonSurface';
import {SECONDARY_TEXT} from '../../components/Cells/GlassCard';
import type {SettingsStackParamList} from '../../navigation/types';
import {listSupportArticles, type SupportArticle} from '../../services/support';
import {useAppSelector} from '../../store/hooks';
import {
  styles,
  SupportChatButton,
  SupportError,
  SupportLayout,
  SupportMarkdown,
} from '../../components/Support/SupportLayout';

export default function Support({
  navigation,
}: StackScreenProps<SettingsStackParamList, 'Support'>) {
  const {t} = useTranslation('settingsTab');
  const languageCode = useAppSelector(state => state.settings.languageCode);
  const [articles, setArticles] = useState<SupportArticle[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setArticles(undefined);
    setFailed(false);
    listSupportArticles(languageCode).then(
      result => {
        if (active) setArticles(result);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [languageCode, retry]);
  return (
    <SupportLayout titleKey="support_title" scroll>
      <Text accessibilityRole="header" style={styles.heading}>
        {t('support_articles')}
      </Text>
      {failed ? (
        <SupportError
          message={t('support_articles_error')}
          retry={() => setRetry(n => n + 1)}
        />
      ) : !articles ? (
        <ActivityIndicator color={GLASS_BUTTON_TINT} />
      ) : articles.length === 0 ? (
        <Text style={styles.hint}>{t('support_no_articles')}</Text>
      ) : (
        <View style={styles.card}>
          {articles.map((article, index) => (
            <React.Fragment key={article.id}>
              {index > 0 && <View style={styles.separator} />}
              <Pressable
                accessibilityRole="button"
                style={local.row}
                onPress={() =>
                  navigation.navigate('SupportArticle', {article})
                }>
                <Text style={[styles.label, local.title]}>{article.title}</Text>
                <Text accessible={false} style={local.chevron}>
                  ›
                </Text>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      )}
      <SupportChatButton onPress={() => navigation.navigate('SupportChat')} />
    </SupportLayout>
  );
}

export function SupportArticleScreen({
  route,
  navigation,
}: StackScreenProps<SettingsStackParamList, 'SupportArticle'>) {
  const {article} = route.params;
  return (
    <SupportLayout titleKey="support_articles" scroll>
      <View style={[styles.card, local.article]}>
        <Text accessibilityRole="header" selectable style={styles.heading}>
          {article.title}
        </Text>
        <SupportMarkdown>{article.content}</SupportMarkdown>
      </View>
      <SupportChatButton onPress={() => navigation.navigate('SupportChat')} />
    </SupportLayout>
  );
}

const local = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    minHeight: 52,
    gap: 12,
  },
  title: {flex: 1, lineHeight: 22},
  chevron: {fontSize: 24, color: SECONDARY_TEXT},
  article: {padding: 18, gap: 8},
});
