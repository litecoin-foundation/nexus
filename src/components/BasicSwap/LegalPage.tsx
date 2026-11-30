import React, {useContext} from 'react';
import {ScrollView, StyleSheet, Text, TouchableOpacity} from 'react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import {PRIVACY_TEXT, TERMS_TEXT} from '../../assets/basicswap/legalTexts';
import {colors, getMbsxStyles} from '../../theme/basicswap';

export type LegalKind = 'terms' | 'privacy';

export const LEGAL_PAGES: Record<LegalKind, {title: string; text: string}> = {
  terms: {title: 'Terms and Conditions', text: TERMS_TEXT},
  privacy: {title: 'Privacy Policy', text: PRIVACY_TEXT},
};

type Props = {kind: LegalKind; onBack?: () => void};

const LegalPage: React.FC<Props> = ({kind, onBack}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const page = LEGAL_PAGES[kind];
  return (
    <ScrollView
      style={onBack ? look.overlay : look.screen}
      contentContainerStyle={look.content}
      testID={`mbsx-legal-${kind}`}>
      {onBack ? <Text style={look.title}>{page.title}</Text> : null}
      <Text testID={`mbsx-legal-text-${kind}`} style={look.text}>
        {page.text}
      </Text>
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
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
  },
});

export default LegalPage;
