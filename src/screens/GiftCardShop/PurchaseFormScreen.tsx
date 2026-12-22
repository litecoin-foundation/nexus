import React, {
  useEffect,
  useContext,
  useState,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import {
  View,
  Pressable,
  Image,
  TextInput,
  ScrollView,
  StyleSheet,
  Platform,
  InputAccessoryView,
  Keyboard,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {useTranslation} from 'react-i18next';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';

import {
  Brand,
  GiftCardClient,
  InitiatePurchaseResponseData,
  formatCurrency,
} from '../../services/giftcards';
import {
  GiftCardProvider,
  usePurchaseFlow,
} from '../../components/GiftCardShop/hooks';
import {colors} from '../../components/GiftCardShop/theme';
import ShopHeaderBackground from '../../components/GiftCardShop/ShopHeaderBackground';
import {SHEET_BACKGROUND} from '../../components/GlassTxRows';
import BlueButtonV2 from '../../components/ButtonsV2/BlueButtonV2';
import {GAP_RATIO} from '../../components/ButtonsV2/fixedBottomStyle';
import TOSCheckModal from '../../components/Modals/TOSCheckModal';

import {SvgXml} from 'react-native-svg';
import CustomSafeAreaView from '../../components/CustomSafeAreaView';
import {
  bundledBrandIcon,
  svgViewBoxSize,
} from '../../components/GiftCardShop/brandIcons';
import TranslateText from '../../components/TranslateText';
import ScreenHeader, {
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from '../../components/ScreenHeader';
import {ScreenSizeContext} from '../../context/screenSize';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setTosAgreed} from '../../reducers/nexusshopaccount';

interface PurchaseFormScreenProps {
  route: {
    params: {
      brand: Brand;
      initialAmount?: number;
      onPaymentSuccess?: (txid: string) => void;
    };
  };
  navigation: any;
}

interface PurchaseFormContentProps {
  brand: Brand;
  initialAmount?: number;
  onInitiate: (initiateResponse: InitiatePurchaseResponseData) => void;
  navigation: any;
}

// Match the frosted finish of the denomination rail and V2 clear buttons.
const GLASS_SHEEN = [
  'rgba(255,255,255,0.16)',
  'rgba(255,255,255,0.025)',
  'rgba(255,255,255,0.08)',
];

const AnimatedPressable: React.FC<{
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  containerStyle?: any;
  style?: any;
  children: React.ReactNode;
}> = ({onPress, disabled, selected, containerStyle, style, children}) => {
  const scaler = useSharedValue(1);
  const motionStyle = useAnimatedStyle(() => ({
    transform: [{scale: scaler.value}],
  }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{selected, disabled: !!disabled}}
      hitSlop={{top: 3, bottom: 3, left: 0, right: 0}}
      style={containerStyle}
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => {
        scaler.value = withSpring(0.96, {mass: 1});
      }}
      onPressOut={() => {
        scaler.value = withSpring(1, {mass: 0.7});
      }}>
      <Animated.View style={[style, motionStyle]}>{children}</Animated.View>
    </Pressable>
  );
};

// NOTE: the logo's width / height, so its box can hug it; square until a remote
// logo's size arrives (or when it can't be read)
const useLogoAspectRatio = (
  logoSvg: string | undefined,
  logoModule: number | undefined,
  logoUri: string | undefined,
): number => {
  const bundledRatio = useMemo(() => {
    if (logoSvg !== undefined) {
      const box = svgViewBoxSize(logoSvg);
      return box ? box.width / box.height : 1;
    }
    if (logoModule !== undefined) {
      const asset = Image.resolveAssetSource(logoModule);
      return asset && asset.width > 0 && asset.height > 0
        ? asset.width / asset.height
        : 1;
    }
    return undefined;
  }, [logoSvg, logoModule]);

  const [remoteRatio, setRemoteRatio] = useState(1);
  useEffect(() => {
    if (bundledRatio !== undefined || !logoUri) {
      return;
    }
    let cancelled = false;
    Image.getSize(
      logoUri,
      (width, height) => {
        if (!cancelled && width > 0 && height > 0) {
          setRemoteRatio(width / height);
        }
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [bundledRatio, logoUri]);

  return bundledRatio ?? remoteRatio;
};

const PurchaseFormContent: React.FC<PurchaseFormContentProps> = ({
  brand,
  initialAmount,
  onInitiate,
  navigation,
}) => {
  const {t} = useTranslation('nexusShop');
  const {
    amount,
    setAmount,
    currency,
    validation,
    submit,
    loading,
    error,
    initiateResponse,
  } = usePurchaseFlow(brand);

  const {width: SCREEN_WIDTH, height: SCREEN_HEIGHT} =
    useContext(ScreenSizeContext);
  const {headerHeight, rects, paddingHorizontal} = useScreenHeaderLayout();
  const headerFadeStyle = useScreenHeaderArrival();

  const bundledLogo = bundledBrandIcon(brand.slug);
  const logoSvg = bundledLogo?.kind === 'svg' ? bundledLogo.markup : undefined;
  const logoModule =
    bundledLogo?.kind === 'image' ? bundledLogo.module : undefined;
  const logoUri = bundledLogo ? undefined : brand.logo_url || undefined;
  const logoSource =
    logoModule !== undefined
      ? logoModule
      : logoUri !== undefined
        ? {uri: logoUri}
        : undefined;
  const hasLogo = logoSvg !== undefined || logoSource !== undefined;
  const logoAspectRatio = useLogoAspectRatio(logoSvg, logoModule, logoUri);

  const styles = getStyles(
    SCREEN_WIDTH,
    SCREEN_HEIGHT,
    headerHeight,
    logoAspectRatio,
  );

  const [amountText, setAmountText] = useState(
    amount > 0 ? amount.toString() : '',
  );
  const [amountFocused, setAmountFocused] = useState(false);
  const amountInputRef = useRef<TextInput>(null);
  const [accessoryKey, setAccessoryKey] = useState(0);
  const accessoryId = `amountInputDone_${accessoryKey}`;

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      setAccessoryKey(k => k + 1);
    });
    return () => sub.remove();
  }, []);
  // Sync text when amount changes externally (e.g., denomination buttons)
  useEffect(() => {
    const parsedText = parseFloat(amountText.replace(',', '.'));
    if (amount > 0 && amount !== parsedText) {
      setAmountText(amount.toString());
    } else if (amount === 0 && parsedText > 0) {
      setAmountText('');
    }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [amount]);

  useEffect(() => {
    if (initiateResponse) {
      onInitiate(initiateResponse);
    }
  }, [initiateResponse, onInitiate]);

  useEffect(() => {
    if (initialAmount) {
      setAmount(initialAmount);
      setAmountText(initialAmount.toString());
    }
  }, [initialAmount, setAmount]);

  const minAmount = Math.max(
    brand.currencyMinValue ?? 0,
    Number(brand.digital_face_value_limits?.lower || brand.denominations?.[0]),
  );
  const maxAmount = Number(
    brand.digital_face_value_limits?.upper ||
      brand.denominations?.[brand.denominations.length - 1],
  );

  const denominations = (() => {
    const MAX_BUTTONS = 5;
    const allDenoms = brand.denominations?.map(Number).sort((a, b) => a - b);

    if (allDenoms && allDenoms.length > 0) {
      if (allDenoms.length <= MAX_BUTTONS) {
        return allDenoms;
      }
      // Always include first and last, pick evenly-spaced ones in between
      const result: number[] = [allDenoms[0]];
      const innerCount = MAX_BUTTONS - 2;
      for (let i = 1; i <= innerCount; i++) {
        const idx = Math.round((i * (allDenoms.length - 1)) / (innerCount + 1));
        if (!result.includes(allDenoms[idx])) {
          result.push(allDenoms[idx]);
        }
      }
      if (!result.includes(allDenoms[allDenoms.length - 1])) {
        result.push(allDenoms[allDenoms.length - 1]);
      }
      return result;
    }

    // Range-based brand: generate nice round values spread across the range
    if (isNaN(minAmount) || isNaN(maxAmount) || minAmount >= maxAmount) {
      return [minAmount].filter(v => !isNaN(v));
    }
    const candidates = [
      5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 125, 150, 175, 200, 250,
      300, 400, 500, 750, 1000,
    ].filter(d => d >= minAmount && d <= maxAmount);

    if (candidates.length <= MAX_BUTTONS) {
      const result = [...candidates];
      if (!result.includes(minAmount)) result.unshift(minAmount);
      if (!result.includes(maxAmount)) result.push(maxAmount);
      return result.slice(0, MAX_BUTTONS);
    }

    // Pick evenly-spaced candidates, always including first and last
    const result: number[] = [candidates[0]];
    const innerCount = MAX_BUTTONS - 2;
    for (let i = 1; i <= innerCount; i++) {
      const idx = Math.round((i * (candidates.length - 1)) / (innerCount + 1));
      if (!result.includes(candidates[idx])) {
        result.push(candidates[idx]);
      }
    }
    if (!result.includes(candidates[candidates.length - 1])) {
      result.push(candidates[candidates.length - 1]);
    }
    return result;
  })();

  const toSignUp = () => {
    navigation.push('SignUp', {returnTo: true});
  };

  const handleSubmit = async () => {
    try {
      await submit();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message === 'Unauthorized') {
        toSignUp();
      }
    }
  };

  const errorTextValue = error && error !== 'Unauthorized' ? error : undefined;
  const validationError =
    !validation.valid && amount > 0 ? validation.error : undefined;
  const isCustomAmount = !brand.denominations;
  const currencySymbol = formatCurrency(currency);
  const amountFontSize = styles.amountInput.fontSize;
  // The amount stays beside the brand, even when a longer value is entered.
  const maxAmountWidth = styles.amountDisplay.width - 46;
  const inputFontSize = Math.max(
    14,
    Math.min(
      amountFontSize,
      maxAmountWidth / (Math.max(amountText.length, 1) * 0.65),
    ),
  );

  const handleAmountChange = (text: string) => {
    // Normalize decimal separators and cap the fraction at two digits.
    let normalized = text.replace(/,/g, '.').replace(/[^0-9.]/g, '');
    const firstDot = normalized.indexOf('.');
    if (firstDot !== -1) {
      normalized = `${normalized.slice(0, firstDot)}.${normalized
        .slice(firstDot + 1)
        .replace(/\./g, '')
        .slice(0, 2)}`;
    }
    setAmountText(normalized);
    const parsed = parseFloat(normalized);
    setAmount(isNaN(parsed) ? 0 : parsed);
  };

  return (
    <View style={styles.container}>
      <View style={styles.blueHeader} testID="gift-card-purchase-header">
        <ShopHeaderBackground radiusRatio={0.06} />
        <View style={styles.headerCard} testID="gift-card-purchase-summary">
          <View
            style={
              hasLogo ? styles.logoContainer : styles.logoContainerPlaceholder
            }>
            {logoSvg !== undefined ? (
              <SvgXml xml={logoSvg} width="100%" height="100%" />
            ) : logoSource !== undefined ? (
              <Image source={logoSource} style={styles.brandLogo} />
            ) : (
              <View style={[styles.brandLogo, styles.brandLogoPlaceholder]}>
                <TranslateText
                  textValue={brand.name.charAt(0)}
                  maxSizeInPixels={styles.brandLogoText.fontSize}
                  textStyle={styles.brandLogoText}
                  numberOfLines={1}
                />
              </View>
            )}
          </View>
          <View style={styles.brandInfo}>
            <TranslateText
              textValue={brand.name}
              maxSizeInPixels={styles.brandName.fontSize}
              textStyle={styles.brandName}
              numberOfLines={2}
            />
            <TranslateText
              textValue={
                minAmount === maxAmount
                  ? `${formatCurrency(currency)}${minAmount}`
                  : `${formatCurrency(currency)}${minAmount} - ${formatCurrency(currency)}${maxAmount}`
              }
              maxSizeInPixels={styles.brandPrice.fontSize}
              textStyle={styles.brandPrice}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            />
          </View>
          <Pressable
            accessible={false}
            disabled={!isCustomAmount}
            onPress={() => amountInputRef.current?.focus()}
            style={styles.amountDisplay}>
            <TranslateText
              textKey={isCustomAmount ? 'enter_amount' : 'amount'}
              domain="nexusShop"
              maxSizeInPixels={13}
              textStyle={styles.amountLabel}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            />
            <View
              style={[
                styles.amountValueRow,
                isCustomAmount && styles.editableAmount,
                isCustomAmount && amountFocused && styles.editableAmountFocused,
              ]}
              testID="gift-card-amount-field">
              {isCustomAmount && (
                <LinearGradient
                  pointerEvents="none"
                  style={styles.amountFieldSheen}
                  colors={GLASS_SHEEN}
                />
              )}
              <TranslateText
                textValue={currency}
                maxSizeInPixels={12}
                textStyle={styles.currencyCode}
                numberOfLines={1}
              />
              {isCustomAmount ? (
                <TextInput
                  ref={amountInputRef}
                  style={[styles.amountInput, {fontSize: inputFontSize}]}
                  value={amountText}
                  onChangeText={handleAmountChange}
                  onFocus={() => setAmountFocused(true)}
                  onBlur={() => setAmountFocused(false)}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  accessibilityLabel={`${t('enter_amount')} (${currency})`}
                  placeholderTextColor="rgba(255,255,255,0.7)"
                  selectionColor="#AFCBFF"
                  cursorColor="#FFFFFF"
                  inputAccessoryViewID={
                    Platform.OS === 'ios' ? accessoryId : undefined
                  }
                  testID="gift-card-amount-input"
                />
              ) : (
                <TranslateText
                  textValue={amount > 0 ? String(amount) : '—'}
                  maxSizeInPixels={amountFontSize}
                  maxLengthInPixels={maxAmountWidth}
                  textStyle={styles.amountReadout}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                />
              )}
            </View>
          </Pressable>
        </View>
        {denominations.length > 0 && (
          <View
            style={styles.denominationTrack}
            testID="gift-card-denomination-selector">
            <LinearGradient
              pointerEvents="none"
              style={styles.trackSheen}
              colors={GLASS_SHEEN}
            />
            {denominations.map(denom => {
              const selected = amount === Number(denom);
              return (
                <AnimatedPressable
                  key={denom}
                  containerStyle={styles.denominationSlot}
                  selected={selected}
                  style={[
                    styles.denominationButton,
                    selected && styles.denominationButtonSelected,
                  ]}
                  onPress={() => {
                    setAmountText(String(denom));
                    setAmount(Number(denom));
                    Keyboard.dismiss();
                  }}>
                  {selected && (
                    <LinearGradient
                      pointerEvents="none"
                      style={styles.pillSheen}
                      colors={['#FFFFFF', '#E8F0FF']}
                    />
                  )}
                  <TranslateText
                    textValue={`${currencySymbol}${denom}`}
                    maxSizeInPixels={Math.max(13, SCREEN_HEIGHT * 0.019)}
                    textStyle={[
                      styles.denominationText,
                      selected && styles.denominationTextSelected,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.65}
                  />
                </AnimatedPressable>
              );
            })}
          </View>
        )}
      </View>

      {Platform.OS === 'ios' && (
        <InputAccessoryView nativeID={accessoryId}>
          <View style={styles.inputAccessory}>
            <BlueButtonV2
              textKey="ok"
              textDomain="nexusShop"
              onPress={() => Keyboard.dismiss()}
            />
          </View>
        </InputAccessoryView>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.formContainer}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag">
        <View style={styles.detailsCard} testID="gift-card-purchase-details">
          <View style={styles.section}>
            <TranslateText
              textKey="description_title"
              domain="nexusShop"
              maxSizeInPixels={Math.max(14, SCREEN_HEIGHT * 0.018)}
              textStyle={styles.sectionTitle}
              numberOfLines={1}
            />
            {brand.description ? (
              <TranslateText
                textValue={brand.description}
                interpolationObj={{brandName: brand.name}}
                maxSizeInPixels={Math.max(14, SCREEN_HEIGHT * 0.018)}
                textStyle={styles.sectionText}
              />
            ) : (
              <TranslateText
                textKey="gift_card_description"
                domain="nexusShop"
                interpolationObj={{brandName: brand.name}}
                maxSizeInPixels={Math.max(14, SCREEN_HEIGHT * 0.018)}
                textStyle={styles.sectionText}
              />
            )}
          </View>
          <View style={styles.detailDivider} />
          <View style={styles.section}>
            <TranslateText
              textKey="redeem_instructions_title"
              domain="nexusShop"
              maxSizeInPixels={Math.max(14, SCREEN_HEIGHT * 0.018)}
              textStyle={styles.sectionTitle}
              numberOfLines={1}
            />
            {brand.terms ? (
              <TranslateText
                textValue={brand.terms}
                maxSizeInPixels={Math.max(14, SCREEN_HEIGHT * 0.018)}
                textStyle={styles.sectionText}
              />
            ) : (
              <TranslateText
                textKey="redeem_instructions_text"
                domain="nexusShop"
                maxSizeInPixels={Math.max(14, SCREEN_HEIGHT * 0.018)}
                textStyle={styles.sectionText}
              />
            )}
          </View>
        </View>
      </ScrollView>

      <View style={styles.buttonContainer}>
        <CustomSafeAreaView
          styles={styles.safeArea}
          edges={Platform.OS === 'android' ? ['bottom'] : []}>
          {(errorTextValue || validationError) && (
            <View style={styles.feedback} accessibilityLiveRegion="polite">
              {errorTextValue && (
                <TranslateText
                  textValue={errorTextValue}
                  domain="nexusShop"
                  maxSizeInPixels={Math.max(13, SCREEN_HEIGHT * 0.017)}
                  textStyle={styles.feedbackText}
                />
              )}
              {validationError && validationError !== errorTextValue && (
                <TranslateText
                  textValue={validationError}
                  domain="nexusShop"
                  maxSizeInPixels={Math.max(13, SCREEN_HEIGHT * 0.017)}
                  textStyle={styles.feedbackText}
                />
              )}
            </View>
          )}
          <BlueButtonV2
            textKey="continue_purchase"
            textDomain="nexusShop"
            onPress={handleSubmit}
            disabled={!validation.valid || loading}
            loading={loading}
          />
        </CustomSafeAreaView>
      </View>

      <ScreenHeader
        rects={rects}
        paddingHorizontal={paddingHorizontal}
        titleKey="purchase"
        titleDomain="nexusShop"
        fadeStyle={headerFadeStyle}
      />
    </View>
  );
};

const PurchaseFormScreen: React.FC<PurchaseFormScreenProps> = ({
  route,
  navigation,
}) => {
  const {brand, initialAmount, onPaymentSuccess} = route.params ?? {};
  const client = useMemo(() => new GiftCardClient(), []);
  const dispatch = useAppDispatch();
  const tosAgreed = useAppSelector(state => state.nexusshopaccount!.tosAgreed);

  const [showTOS, setShowTOS] = useState(false);
  const [pendingResponse, setPendingResponse] =
    useState<InitiatePurchaseResponseData | null>(null);

  const navigateToPayment = useCallback(
    (initiateResponse: InitiatePurchaseResponseData) => {
      navigation.navigate('PayForGiftCard', {
        initiateResponse,
        brandName: brand?.name,
        onPaymentSuccess,
      });
    },
    [brand, navigation, onPaymentSuccess],
  );

  const handleInitiate = useCallback(
    (initiateResponse: InitiatePurchaseResponseData) => {
      if (tosAgreed) {
        navigateToPayment(initiateResponse);
      } else {
        setPendingResponse(initiateResponse);
        setShowTOS(true);
      }
    },
    [tosAgreed, navigateToPayment],
  );

  const handleTOSContinue = useCallback(() => {
    setShowTOS(false);
    dispatch(setTosAgreed(true));
    if (pendingResponse) {
      navigateToPayment(pendingResponse);
      setPendingResponse(null);
    }
  }, [pendingResponse, navigateToPayment, dispatch]);

  if (!brand) {
    return null;
  }

  return (
    <GiftCardProvider client={client}>
      <PurchaseFormContent
        brand={brand}
        initialAmount={initialAmount}
        onInitiate={handleInitiate}
        navigation={navigation}
      />
      <TOSCheckModal
        isVisible={showTOS}
        close={() => setShowTOS(false)}
        onContinue={handleTOSContinue}
      />
    </GiftCardProvider>
  );
};

const getStyles = (
  screenWidth: number,
  screenHeight: number,
  headerHeight: number,
  logoAspectRatio: number,
) => {
  const logoBoxHeight = Math.min(screenWidth * 0.12, 44);
  const logoPadding = logoBoxHeight * 0.16;
  const logoBoxWidth = Math.min(
    Math.max(
      logoBoxHeight,
      (logoBoxHeight - logoPadding * 2) * logoAspectRatio + logoPadding * 2,
    ),
    Math.min(screenWidth * 0.16, 64),
  );
  const radius = screenHeight * 0.043;
  const trackHeight = 44;
  const trackPadding = 3;
  const segmentRadius = (trackHeight - trackPadding * 2) / 2;
  const amountFontSize = 22;
  const contentPadding = screenWidth * 0.04;

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: SHEET_BACKGROUND,
    },
    blueHeader: {
      width: screenWidth,
      paddingTop: headerHeight + 4,
      paddingHorizontal: screenWidth * 0.05,
      paddingBottom: Math.max(15, screenHeight * 0.019),
      gap: 10,
    },
    scrollView: {
      flex: 1,
    },
    formContainer: {
      padding: contentPadding,
      paddingBottom: screenHeight * 0.02,
    },
    headerCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Math.min(screenWidth * 0.026, 12),
    },
    logoContainer: {
      width: logoBoxWidth,
      height: logoBoxHeight,
      borderRadius: logoBoxHeight * 0.36,
      borderCurve: 'continuous',
      backgroundColor: 'rgba(255,255,255,0.98)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.8)',
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
      padding: logoPadding,
    },
    logoContainerPlaceholder: {
      width: logoBoxHeight,
      height: logoBoxHeight,
      borderRadius: logoBoxHeight * 0.36,
      borderCurve: 'continuous',
      backgroundColor: 'rgba(255,255,255,0.98)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.8)',
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
    },
    brandLogo: {
      width: '100%',
      height: '100%',
      objectFit: 'contain',
    },
    brandLogoPlaceholder: {
      justifyContent: 'center',
      alignItems: 'center',
    },
    brandLogoText: {
      fontSize: logoBoxHeight * 0.44,
      fontWeight: '700',
      color: '#1162E6',
    },
    brandInfo: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    brandName: {
      fontFamily: 'Satoshi Variable',
      fontSize: 16,
      fontWeight: '700',
      color: colors.white,
    },
    brandPrice: {
      fontSize: 12,
      fontWeight: '500',
      color: 'rgba(255,255,255,0.82)',
    },
    amountDisplay: {
      width: Math.min(132, screenWidth * 0.32),
      justifyContent: 'center',
      gap: 3,
    },
    amountLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.white,
      paddingHorizontal: 10,
    },
    currencyCode: {
      fontSize: 11,
      fontWeight: '600',
      color: 'rgba(255,255,255,0.88)',
    },
    amountValueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 10,
      gap: 4,
      height: 38,
    },
    editableAmount: {
      borderRadius: 19,
      borderCurve: 'continuous',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(238,235,235,0.45)',
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    editableAmountFocused: {
      borderColor: 'rgba(255,255,255,0.9)',
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    amountFieldSheen: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 19,
      borderCurve: 'continuous',
    },
    amountInput: {
      flex: 1,
      minWidth: 0,
      paddingVertical: 0,
      paddingHorizontal: 0,
      textAlign: 'right',
      includeFontPadding: false,
      fontFamily: 'Satoshi Variable',
      fontSize: amountFontSize,
      fontWeight: '700',
      color: colors.white,
      fontVariant: ['tabular-nums'],
    },
    amountReadout: {
      fontFamily: 'Satoshi Variable',
      fontSize: amountFontSize,
      fontWeight: '700',
      color: colors.white,
      fontVariant: ['tabular-nums'],
      textAlign: 'right',
    },
    denominationTrack: {
      flexDirection: 'row',
      alignItems: 'center',
      height: trackHeight,
      padding: trackPadding,
      borderRadius: trackHeight / 2,
      borderCurve: 'continuous',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.32)',
      backgroundColor: 'rgba(255,255,255,0.10)',
    },
    trackSheen: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: trackHeight / 2,
      borderCurve: 'continuous',
    },
    denominationSlot: {
      flex: 1,
      minWidth: 0,
      height: '100%',
    },
    denominationButton: {
      flex: 1,
      paddingHorizontal: 3,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: segmentRadius,
      borderCurve: 'continuous',
    },
    pillSheen: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: segmentRadius,
      borderCurve: 'continuous',
    },
    denominationButtonSelected: {
      backgroundColor: '#fff',
      boxShadow: [
        {offsetX: 0, offsetY: 2, blurRadius: 6, color: 'rgba(0,0,0,0.14)'},
      ],
    },
    denominationText: {
      fontSize: 13,
      fontWeight: '600',
      color: 'rgba(255,255,255,0.86)',
    },
    denominationTextSelected: {
      color: '#1162E6',
      fontWeight: '700',
    },
    detailsCard: {
      backgroundColor: colors.white,
      borderRadius: radius,
      borderCurve: 'continuous',
      paddingHorizontal: screenWidth * 0.045,
    },
    section: {
      paddingVertical: 12,
      gap: 6,
    },
    detailDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: 'rgba(60,60,67,0.14)',
    },
    sectionTitle: {
      fontSize: Math.max(14, screenHeight * 0.017),
      fontWeight: '700',
      color: '#747E87',
      letterSpacing: 0.5,
    },
    sectionText: {
      fontSize: Math.max(14, screenHeight * 0.017),
      color: '#404650',
      lineHeight: Math.max(20, screenHeight * 0.024),
    },
    buttonContainer: {
      backgroundColor: SHEET_BACKGROUND,
      paddingHorizontal: screenWidth * GAP_RATIO,
      paddingTop: screenHeight * 0.012,
      paddingBottom: screenWidth * GAP_RATIO,
    },
    safeArea: {
      gap: screenHeight * 0.008,
    },
    feedback: {
      alignItems: 'center',
    },
    feedbackText: {
      color: '#A44934',
      fontFamily: 'Satoshi Variable',
      fontWeight: '600',
      fontSize: Math.max(13, screenHeight * 0.015),
      textAlign: 'center',
    },
    inputAccessory: {
      width: screenWidth,
      height: screenHeight * 0.06 + 20,
      paddingHorizontal: screenWidth * 0.1,
      paddingVertical: 10,
    },
  });
};

export default PurchaseFormScreen;
