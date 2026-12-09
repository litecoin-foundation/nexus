import React, {useContext, useMemo, useRef} from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {BlurTargetView, BlurView} from 'expo-blur';
import {useTranslation} from 'react-i18next';
import LinearGradient from 'react-native-linear-gradient';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  EnrichedMarkdownText,
  type MarkdownImageOccurrence,
  type MarkdownStyle,
} from 'react-native-enriched-markdown';

import ScreenHeader, {
  ScreenHeaderCard,
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from '../ScreenHeader';
import {PRIMARY_TEXT, SECONDARY_TEXT} from '../Cells/GlassCard';
import {GLASS_BUTTON_TINT} from '../Buttons/GlassButtonSurface';
import BlueButtonV2 from '../ButtonsV2/BlueButtonV2';
import {
  BAND_BLUR_HEIGHT_RATIO,
  BAND_BLUR_SIGMA,
  getTabBarBandHeight,
} from '../glassTabBarLayout';
import {ScreenSizeContext} from '../../context/screenSize';

const SCREEN_BACKGROUND = '#F2F6FA';
const PAGE_PADDING = 18;
const BLUR_LAYER_COUNT = 9;
const BLUR_LAYERS = Array.from({length: BLUR_LAYER_COUNT}, (_, index) => {
  const depth = (index + 1) / (BLUR_LAYER_COUNT + 1);
  return {
    radius: Math.max(1, (BAND_BLUR_SIGMA * (index + 1)) / BLUR_LAYER_COUNT),
    style: {
      top: `${Math.sqrt(depth) * 100}%` as const,
      opacity: Platform.OS === 'android' ? depth ** 1.5 : undefined,
    },
  };
});
const FADE_COLORS = [
  `${SCREEN_BACKGROUND}00`,
  `${SCREEN_BACKGROUND}18`,
  `${SCREEN_BACKGROUND}66`,
  SCREEN_BACKGROUND,
];
const FADE_LOCATIONS = [0, 0.45, 0.75, 1];

function SupportScrollView({
  children,
  bottomInset,
}: React.PropsWithChildren<{bottomInset: number}>) {
  const {height} = useContext(ScreenSizeContext);
  const blurHeight =
    getTabBarBandHeight(height, bottomInset) * BAND_BLUR_HEIGHT_RATIO;
  const bottomClearance = Math.max(bottomInset, blurHeight);
  const blurTarget = useRef<View>(null);
  const androidBlur = Platform.OS === 'android' && Platform.Version >= 31;

  const scrollView = (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustsScrollIndicatorInsets={false}
      scrollIndicatorInsets={{bottom: bottomClearance}}
      contentContainerStyle={[
        styles.page,
        {paddingBottom: PAGE_PADDING + bottomClearance},
      ]}>
      {children}
    </ScrollView>
  );

  return (
    <>
      {androidBlur ? (
        <BlurTargetView ref={blurTarget} style={styles.content}>
          {scrollView}
        </BlurTargetView>
      ) : (
        scrollView
      )}
      <View
        pointerEvents="none"
        style={[styles.bottomFade, {height: blurHeight}]}>
        {/* iOS accumulates weak blurs. Android samples the same target for
            each layer, so fade those layers in to soften their boundaries. */}
        {(Platform.OS === 'ios' || androidBlur) &&
          BLUR_LAYERS.map(({radius, style}) => (
            <BlurView
              key={style.top}
              style={[StyleSheet.absoluteFill, style]}
              tint="light"
              intensity={androidBlur ? radius : 3}
              blurTarget={blurTarget}
              blurMethod="dimezisBlurViewSdk31Plus"
              blurReductionFactor={1}
            />
          ))}
        <LinearGradient
          colors={FADE_COLORS}
          locations={FADE_LOCATIONS}
          style={StyleSheet.absoluteFill}
        />
      </View>
    </>
  );
}

export function SupportLayout({
  titleKey,
  scroll = false,
  children,
}: React.PropsWithChildren<{titleKey: string; scroll?: boolean}>) {
  const {cardHeight, rects, paddingHorizontal} = useScreenHeaderLayout();
  const fadeStyle = useScreenHeaderArrival();
  const insets = useSafeAreaInsets();
  const bottomPadding = scroll ? 0 : insets.bottom;
  return (
    <View style={styles.screen}>
      <View style={{height: cardHeight}}>
        <ScreenHeaderCard cardHeight={cardHeight} />
        <ScreenHeader
          rects={rects}
          paddingHorizontal={paddingHorizontal}
          fadeStyle={fadeStyle}
          titleDomain="settingsTab"
          titleKey={titleKey}
        />
      </View>
      <View
        style={[
          styles.content,
          {
            paddingLeft: insets.left,
            paddingRight: insets.right,
            paddingBottom: bottomPadding,
          },
        ]}>
        {scroll ? (
          <SupportScrollView bottomInset={insets.bottom}>
            {children}
          </SupportScrollView>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

export function SupportError({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  const {t} = useTranslation('settingsTab');
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={styles.hint}>
        {message}
      </Text>
      {retry && (
        <Pressable accessibilityRole="button" onPress={retry} hitSlop={8}>
          <Text style={styles.link}>{t('support_retry')}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function SupportChatButton({onPress}: {onPress: () => void}) {
  return (
    <BlueButtonV2
      textKey="support_chat_button"
      textDomain="settingsTab"
      onPress={onPress}
    />
  );
}

export function useSupportLink() {
  const {t} = useTranslation('settingsTab');
  return (url: string) => {
    if (/^https?:\/\//i.test(url)) {
      Linking.openURL(url).catch(() => Alert.alert(t('support_link_error')));
    }
  };
}

const text = {fontFamily: 'Satoshi Variable', color: PRIMARY_TEXT};
const body = {...text, fontSize: 16, lineHeight: 24};
const markdownStyle: MarkdownStyle = {
  paragraph: body,
  list: body,
  blockquote: body,
  table: text,
  h1: {...text, fontSize: 24, lineHeight: 30},
  h2: {...text, fontSize: 21, lineHeight: 27},
  h3: {...text, fontSize: 18, lineHeight: 24},
  h4: body,
  h5: body,
  h6: body,
  link: {color: GLASS_BUTTON_TINT},
};
// Math is off so "$5 to $10" stays text; a single newline is a line break.
const md4cFlags = {latexMath: false, hardSoftBreaks: true};

// An empty URI blocks images whose URLs do not use HTTPS.
const BLOCKED_IMAGE = {uri: ''};
const httpsImage = ({url}: MarkdownImageOccurrence) =>
  /^https:\/\//i.test(url) ? undefined : BLOCKED_IMAGE;

export function SupportMarkdown({children}: {children: string}) {
  const {t} = useTranslation('settingsTab');
  const openLink = useSupportLink();
  const selectionMenu = useMemo(
    () => ({
      copy: {label: t('nexusShop:copy')},
      copyAsMarkdown: {enabled: false},
      copyImageUrl: {enabled: false},
    }),
    [t],
  );
  return (
    <EnrichedMarkdownText
      // Only the GitHub flavor supports resolveImageSource.
      flavor="github"
      markdown={children}
      markdownStyle={markdownStyle}
      md4cFlags={md4cFlags}
      resolveImageSource={httpsImage}
      onLinkPress={({url}) => openLink(url)}
      // The iOS preview would load the page without the user opening it.
      enableLinkPreview={false}
      enableTaskListItemToggle={false}
      selectionMenuConfig={selectionMenu}
    />
  );
}

export const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: SCREEN_BACKGROUND},
  content: {flex: 1},
  page: {padding: PAGE_PADDING, gap: 14},
  bottomFade: {position: 'absolute', left: 0, right: 0, bottom: 0},
  card: {backgroundColor: '#fff', borderRadius: 22, overflow: 'hidden'},
  heading: {
    fontFamily: 'Satoshi Variable',
    fontSize: 23,
    fontWeight: '700',
    color: PRIMARY_TEXT,
  },
  label: {
    fontFamily: 'Satoshi Variable',
    fontSize: 16,
    fontWeight: '700',
    color: PRIMARY_TEXT,
  },
  hint: {
    fontFamily: 'Satoshi Variable',
    fontSize: 15,
    lineHeight: 21,
    color: SECONDARY_TEXT,
  },
  link: {
    fontFamily: 'Satoshi Variable',
    fontSize: 15,
    fontWeight: '700',
    color: GLASS_BUTTON_TINT,
  },
  field: {
    fontFamily: 'Satoshi Variable',
    backgroundColor: '#fff',
    color: PRIMARY_TEXT,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    minHeight: 48,
  },
  notice: {alignItems: 'center', padding: 16, gap: 8},
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#D9E0E7',
    marginHorizontal: 16,
  },
});
