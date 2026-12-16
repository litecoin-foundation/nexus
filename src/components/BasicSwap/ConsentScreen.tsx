import React, {useContext, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import SwapFooter from './SwapFooter';
import BlueButtonV2 from '../ButtonsV2/BlueButtonV2';
import {GlassCard, GlassCardHairline} from '../Cells/GlassCard';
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
    <View style={look.screen}>
      <ScrollView contentContainerStyle={look.content} testID="mbsx-consent">
        <Text style={look.title}>Swap terms</Text>
        <Text style={look.note}>
          Read the Terms and Conditions, the Privacy Policy and the Disclaimer,
          and accept them to use swaps.
        </Text>
        <GlassCard>
          {(['terms', 'privacy', 'disclaimer'] as const).map((kind, index) => (
            <React.Fragment key={kind}>
              {index > 0 ? <GlassCardHairline /> : null}
              <TouchableOpacity
                testID={`mbsx-consent-${kind}`}
                accessibilityRole="link"
                disabled={saving}
                style={look.document}
                onPress={() => setPage(kind)}>
                <Text style={look.documentTitle}>
                  {LEGAL_PAGES[kind].title}
                </Text>
                <Text style={look.chevron}>›</Text>
              </TouchableOpacity>
            </React.Fragment>
          ))}
        </GlassCard>
      </ScrollView>
      <SwapFooter
        aboveTabs
        notice={
          error ? (
            <Text testID="mbsx-consent-error" style={styles.error}>
              {error}
            </Text>
          ) : null
        }>
        <BlueButtonV2
          testID="mbsx-consent-accept"
          textValue="Agree and continue"
          loading={saving}
          onPress={accept}
        />
      </SwapFooter>
    </View>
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
    fontSize: 28,
    fontWeight: '700',
  },
  note: {
    marginBottom: 16,
    color: colors.textSecondary,
    fontFamily: 'Satoshi Variable',
    fontSize: 16,
    lineHeight: 24,
  },
  document: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  documentTitle: {
    flex: 1,
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
    fontSize: 16,
    color: colors.text,
  },
  chevron: {
    fontFamily: 'Satoshi Variable',
    fontSize: 24,
    color: colors.textSecondary,
  },
});

export default ConsentScreen;
