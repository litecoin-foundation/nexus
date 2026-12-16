import React, {useContext, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
} from 'react-native';
import {
  EnrichedMarkdownText,
  type MarkdownStyle,
} from 'react-native-enriched-markdown';

import {ScreenSizeContext} from '../../context/screenSize';
import {httpGet} from '../../services/basicswap/http';
import {useAppSelector} from '../../store/hooks';
import {colors, getMbsxStyles} from '../../theme/basicswap';

export type LegalKind = 'terms' | 'privacy' | 'disclaimer';

export const LEGAL_PAGES: Record<LegalKind, {title: string; url: string}> = {
  terms: {
    title: 'Terms and Conditions',
    url: 'https://coreswaps.com/terms.md',
  },
  privacy: {
    title: 'Privacy Policy',
    url: 'https://coreswaps.com/privacy.md',
  },
  disclaimer: {
    title: 'Disclaimer',
    url: 'https://coreswaps.com/disclaimer.md',
  },
};

const text = {fontFamily: 'Satoshi Variable', color: colors.text};
const body = {...text, fontSize: 14, lineHeight: 21};
const markdownStyle: MarkdownStyle = {
  paragraph: body,
  list: body,
  table: {...text, fontSize: 14, borderColor: colors.track},
  h1: {...text, fontSize: 20, lineHeight: 26},
  h2: {...text, fontSize: 17, lineHeight: 23},
  h3: {...text, fontSize: 15, lineHeight: 21},
};
// Dollar amounts stay text
const md4cFlags = {latexMath: false};
// The text came over Tor when it is on, so the page must not load anything itself
const BLOCKED_IMAGE = {uri: ''};
const blockImage = () => BLOCKED_IMAGE;

type Props = {kind: LegalKind; onBack?: () => void};

const LegalPage: React.FC<Props> = ({kind, onBack}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const torEnabled = useAppSelector(state => state.settings.torEnabled);
  const page = LEGAL_PAGES[kind];
  const [markdown, setMarkdown] = useState<string>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setMarkdown(undefined);
    setError('');
    httpGet(page.url, torEnabled).then(
      fetched => current && setMarkdown(fetched),
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [page.url, torEnabled, attempt]);

  return (
    <ScrollView
      style={onBack ? look.overlay : look.screen}
      contentContainerStyle={look.content}
      testID={`mbsx-legal-${kind}`}>
      {onBack ? <Text style={look.title}>{page.title}</Text> : null}
      {error ? (
        <>
          <Text testID={`mbsx-legal-error-${kind}`} style={styles.error}>
            {`Couldn't load the ${page.title}: ${error}`}
          </Text>
          <TouchableOpacity
            testID="mbsx-legal-retry"
            style={styles.buttonSecondary}
            onPress={() => setAttempt(n => n + 1)}>
            <Text style={styles.buttonSecondaryText}>Try Again</Text>
          </TouchableOpacity>
        </>
      ) : markdown === undefined ? (
        <ActivityIndicator
          testID={`mbsx-legal-loading-${kind}`}
          color={colors.text}
          style={look.text}
        />
      ) : (
        <EnrichedMarkdownText
          testID={`mbsx-legal-text-${kind}`}
          flavor="github"
          markdown={markdown}
          markdownStyle={markdownStyle}
          md4cFlags={md4cFlags}
          resolveImageSource={blockImage}
          enableLinkPreview={false}
          containerStyle={look.text}
        />
      )}
      {onBack ? (
        <TouchableOpacity
          testID="mbsx-legal-back"
          style={styles.buttonSecondary}
          onPress={onBack}>
          <Text style={styles.buttonSecondaryText}>Back</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
};

export const TermsOfService = () => <LegalPage kind="terms" />;
export const PrivacyPolicy = () => <LegalPage kind="privacy" />;
export const Disclaimer = () => <LegalPage kind="disclaimer" />;

const look = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.page,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.page,
  },
  content: {
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  title: {
    marginBottom: 16,
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  text: {
    marginBottom: 24,
  },
});

export default LegalPage;
