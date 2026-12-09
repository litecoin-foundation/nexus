import React, {useContext, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import WebView from 'react-native-webview';
import type {ShouldStartLoadRequest} from 'react-native-webview/lib/WebViewTypes';

import {ScreenSizeContext} from '../../context/screenSize';
import {fetchLegalText} from '../../services/basicswap/legal';
import {useAppSelector} from '../../store/hooks';
import {colors, getMbsxStyles} from '../../theme/basicswap';

export type LegalKind = 'terms' | 'privacy' | 'disclaimer';

export const LEGAL_PAGES: Record<LegalKind, {title: string; url: string}> = {
  terms: {
    title: 'Terms and Conditions',
    url: 'https://coreswaps.com/terms.html',
  },
  privacy: {
    title: 'Privacy Policy',
    url: 'https://coreswaps.com/privacy.html',
  },
  disclaimer: {
    title: 'Disclaimer',
    url: 'https://coreswaps.com/disclaimer.html',
  },
};

const DOCUMENT_STYLE =
  `body{margin:0;padding:0 0 24px;background:${colors.page};color:${colors.text};` +
  'font-family:sans-serif;font-size:14px;line-height:1.5}' +
  'h1{font-size:20px}h2{font-size:17px;margin-top:24px}h3{font-size:15px}' +
  'table{border-collapse:collapse;width:100%}' +
  `th,td{border:1px solid ${colors.track};padding:6px;text-align:left;vertical-align:top}` +
  `a{color:${colors.primary}}`;

// The page is fetched by the app, over Tor when it is on: the WebView must never load anything itself
export const legalDocument = (html: string): string => {
  const article = /<article[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" ' +
    "content=\"default-src 'none'; style-src 'unsafe-inline'\">" +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<style>${DOCUMENT_STYLE}</style></head>` +
    `<body>${article ? article[1] : html}</body></html>`
  );
};

export const allowLegalLoad = (request: ShouldStartLoadRequest): boolean => {
  if (request.url.startsWith('mailto:')) {
    Linking.openURL(request.url).catch(() => {});
    return false;
  }
  return request.url === 'about:blank';
};

type Props = {kind: LegalKind; onBack?: () => void};

const LegalPage: React.FC<Props> = ({kind, onBack}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const torEnabled = useAppSelector(state => state.settings.torEnabled);
  const page = LEGAL_PAGES[kind];
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setHtml(null);
    setError('');
    fetchLegalText(page.url, torEnabled).then(
      body => current && setHtml(body),
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [page.url, torEnabled, attempt]);

  return (
    <View
      style={[onBack ? look.overlay : look.screen, look.content]}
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
      ) : html === null ? (
        <ActivityIndicator
          testID={`mbsx-legal-loading-${kind}`}
          color={colors.text}
          style={look.loading}
        />
      ) : (
        <WebView
          testID={`mbsx-legal-text-${kind}`}
          style={look.document}
          source={{html: legalDocument(html)}}
          originWhitelist={['*']}
          javaScriptEnabled={false}
          onShouldStartLoadWithRequest={allowLegalLoad}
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
    </View>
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
  loading: {
    marginVertical: 24,
  },
  document: {
    flex: 1,
    marginBottom: 24,
    backgroundColor: colors.page,
  },
});

export default LegalPage;
