import React, {useContext, useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, TouchableOpacity} from 'react-native';

import {ScreenSizeContext} from '../../context/screenSize';
import BlueButtonV2 from '../ButtonsV2/BlueButtonV2';
import {GlassCard, GlassCardHairline} from '../Cells/GlassCard';
import {refreshRates} from '../../services/basicswap/rates';
import {
  LEGAL_DOCUMENTS,
  LEGAL_KINDS,
  acceptTexts,
  changedKinds,
  consentDue,
  fetchedTexts,
  readAccepted,
  type LegalTexts,
} from '../../services/basicswap/consent';
import {useAppSelector} from '../../store/hooks';
import {colors, getMbsxStyles} from '../../theme/basicswap';
import LegalPage, {type LegalKind} from './LegalPage';

type Props = {onAccepted: () => void};

const ConsentScreen: React.FC<Props> = ({onAccepted}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);
  const [page, setPage] = useState<LegalKind | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [texts, setTexts] = useState(fetchedTexts);
  const torEnabled = useAppSelector(state => state.settings.torEnabled);
  const [accepted, setAccepted] = useState<LegalTexts | null>(null);

  useEffect(() => {
    let left = false;
    readAccepted().then(
      read => !left && setAccepted(read ? read.texts : null),
      () => undefined,
    );
    return () => {
      left = true;
    };
  }, []);

  const changed = texts && accepted ? changedKinds(texts, accepted) : [];

  if (page) {
    return (
      <LegalPage
        kind={page}
        previous={
          accepted && changed.includes(page) ? accepted[page] : undefined
        }
        onBack={() => setPage(null)}
      />
    );
  }

  const retry = () => {
    setSaving(true);
    setError('');
    consentDue(torEnabled === true).then(
      due => {
        setSaving(false);
        if (!due) {
          onAccepted();
          return;
        }
        setTexts(fetchedTexts());
      },
      (e: Error) => {
        setSaving(false);
        setError(e.message);
      },
    );
  };

  const accept = () => {
    if (texts === null) {
      return;
    }
    setSaving(true);
    setError('');
    acceptTexts(texts).then(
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
      <Text style={look.title}>Swap terms</Text>
      <Text style={look.note}>
        {changed.length > 0
          ? 'Some of the swap terms changed since you accepted them. Read what changed and accept them again to keep using swaps.'
          : 'Read the Terms and Conditions, the Privacy Policy and the Disclaimer, and accept them to use swaps.'}
      </Text>
      <GlassCard>
        {LEGAL_KINDS.map((kind, index) => (
          <React.Fragment key={kind}>
            {index > 0 ? <GlassCardHairline /> : null}
            <TouchableOpacity
              testID={`mbsx-consent-${kind}`}
              accessibilityRole="link"
              disabled={saving || texts === null}
              style={look.document}
              onPress={() => setPage(kind)}>
              <Text style={look.documentTitle}>
                {LEGAL_DOCUMENTS[kind].title}
              </Text>
              {changed.includes(kind) ? (
                <Text
                  testID={`mbsx-consent-updated-${kind}`}
                  style={look.updated}>
                  Updated
                </Text>
              ) : null}
              <Text style={look.chevron}>›</Text>
            </TouchableOpacity>
          </React.Fragment>
        ))}
      </GlassCard>
      {error ? (
        <Text testID="mbsx-consent-error" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {texts === null ? (
        <>
          <Text testID="mbsx-consent-unavailable" style={styles.error}>
            Could not load the swap terms. Check your connection and try again.
          </Text>
          <BlueButtonV2
            testID="mbsx-consent-retry"
            textValue="Try Again"
            loading={saving}
            onPress={retry}
          />
        </>
      ) : (
        <BlueButtonV2
          testID="mbsx-consent-accept"
          textValue="Agree and continue"
          loading={saving}
          onPress={accept}
        />
      )}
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
  updated: {
    marginRight: 8,
    color: colors.primary,
    fontFamily: 'Satoshi Variable',
    fontSize: 13,
    fontWeight: '700',
  },
  chevron: {
    fontFamily: 'Satoshi Variable',
    fontSize: 24,
    color: colors.textSecondary,
  },
});

export default ConsentScreen;
