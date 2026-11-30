import React, {useContext, useState} from 'react';
import {ScrollView, StyleSheet, Text, TouchableOpacity} from 'react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import {refreshRates} from '../../services/basicswap/rates';
import {acceptTerms} from '../../services/basicswap/consent';
import {colors, getMbsxStyles} from '../../theme/basicswap';
import LegalPage, {LEGAL_PAGES, type LegalKind} from './LegalPage';

type Props = {onAccepted: () => void};

const ConsentScreen: React.FC<Props> = ({onAccepted}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const [page, setPage] = useState<LegalKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (page) {
    return <LegalPage kind={page} onBack={() => setPage(null)} />;
  }

  const accept = () => {
    setSaving(true);
    setError('');
    acceptTerms().then(
      () => {
        refreshRates();
        onAccepted();
      },
      (e: Error) => {
        setSaving(false);
        setError(e.message);
      },
    );
  };

  return (
    <ScrollView
      style={look.screen}
      contentContainerStyle={look.content}
      testID="mbsx-consent">
      <Text style={look.title}>Terms and Privacy</Text>
      <Text style={look.note}>
        Read the Terms and Conditions and the Privacy Policy, and accept them to
        use swaps.
      </Text>
      {(['terms', 'privacy'] as const).map(kind => (
        <TouchableOpacity
          key={kind}
          testID={`mbsx-consent-${kind}`}
          style={styles.buttonSecondary}
          onPress={() => setPage(kind)}>
          <Text style={styles.buttonSecondaryText}>
            {LEGAL_PAGES[kind].title}
          </Text>
        </TouchableOpacity>
      ))}
      {error ? (
        <Text testID="mbsx-consent-error" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <TouchableOpacity
        testID="mbsx-consent-accept"
        style={[styles.button, saving ? styles.buttonDisabled : null]}
        disabled={saving}
        onPress={accept}>
        <Text style={styles.buttonText}>Accept</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const look = StyleSheet.create({
  screen: {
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
  note: {
    marginBottom: 16,
    color: colors.textSecondary,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
  },
});

export default ConsentScreen;
