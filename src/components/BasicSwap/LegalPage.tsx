import React, {useContext, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
} from 'react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import {
  LEGAL_DOCUMENTS,
  legalText,
  type LegalKind,
} from '../../services/basicswap/consent';
import {colors, getMbsxStyles} from '../../theme/basicswap';
import {LegalDiff, LegalMarkdown} from './LegalText';

export type {LegalKind};

// previous: the text accepted before, when this one differs from it
type Props = {kind: LegalKind; onBack?: () => void; previous?: string};

const LegalPage: React.FC<Props> = ({kind, onBack, previous}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const document = LEGAL_DOCUMENTS[kind];
  const [text, setText] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let left = false;
    legalText(kind).then(
      loaded => !left && setText(loaded),
      () => !left && setText(null),
    );
    return () => {
      left = true;
    };
  }, [kind]);

  return (
    <ScrollView
      style={onBack ? look.overlay : look.screen}
      contentContainerStyle={look.content}
      testID={`mbsx-legal-${kind}`}>
      {onBack ? <Text style={look.title}>{document.title}</Text> : null}
      {text === undefined ? (
        <ActivityIndicator
          testID={`mbsx-legal-loading-${kind}`}
          color={colors.textSecondary}
        />
      ) : text === null ? (
        <Text testID={`mbsx-legal-missing-${kind}`} style={styles.error}>
          Could not load the {document.title}. Check your connection and try
          again.
        </Text>
      ) : (
        <>
          {previous !== undefined && previous !== text ? (
            <>
              <Text style={look.section}>Changes Since You Agreed</Text>
              <LegalDiff
                before={previous}
                after={text}
                testID={`mbsx-legal-diff-${kind}`}
              />
              <Text style={look.section}>Full Text</Text>
            </>
          ) : null}
          <LegalMarkdown text={text} testID={`mbsx-legal-text-${kind}`} />
        </>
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
  section: {
    marginTop: 8,
    marginBottom: 12,
    color: colors.textSecondary,
    fontFamily: 'Satoshi Variable',
    fontSize: 13,
    fontWeight: '700',
  },
});

export default LegalPage;
