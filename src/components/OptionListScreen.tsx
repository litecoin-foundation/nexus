import React, {useCallback, useContext, useMemo, useState} from 'react';
import {
  FlatList,
  Keyboard,
  ListRenderItem,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

import GradientOptionCell from './Cells/GradientOptionCell';
import SearchBar from './SearchBar';
import ScreenHeader, {
  ScreenHeaderCard,
  useScreenHeaderArrival,
  useScreenHeaderLayout,
} from './ScreenHeader';
import {CARD_HEADER_RADIUS_RATIO} from '../animations/useNewMainAnims';
import {SCREEN_CORNER_RADIUS} from '../utils/screenCornerRadius';
import {ScreenSizeContext} from '../context/screenSize';

interface Props<T> {
  titleKey: string;
  titleDomain: string;
  rightLabel?: string;
  options: T[];
  optionKey: (option: T) => string;
  optionTitle: (option: T) => string;
  selectedKey: string;
  onSelect: (option: T) => void;
  search?: {
    placeholder: string;
    matches: (option: T, query: string) => boolean;
  };
  // NOTE: shown in the search bar's place, for lists too short to need one
  note?: React.ReactNode;
}

function OptionListScreen<T>(props: Props<T>) {
  const {
    titleKey,
    titleDomain,
    rightLabel,
    options,
    optionKey,
    optionTitle,
    selectedKey,
    onSelect,
    search,
    note,
  } = props;

  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const insets = useSafeAreaInsets();
  const {cardHeight, rects, paddingHorizontal} = useScreenHeaderLayout();
  const headerFadeStyle = useScreenHeaderArrival();
  const styles = useMemo(
    () =>
      getStyles(
        SCREEN_HEIGHT,
        cardHeight,
        paddingHorizontal,
        paddingHorizontal + (Platform.OS === 'android' ? insets.bottom : 0),
      ),
    [SCREEN_HEIGHT, cardHeight, paddingHorizontal, insets.bottom],
  );

  const [searchFilter, setSearchFilter] = useState('');
  const matches = search?.matches;
  const shownOptions = useMemo(() => {
    const query = searchFilter.trim().toLowerCase();
    if (!query || !matches) {
      return options;
    }
    return options.filter(option => matches(option, query));
  }, [options, matches, searchFilter]);

  const renderItem: ListRenderItem<T> = useCallback(
    ({item, index}) => {
      const key = optionKey(item);
      const next = shownOptions[index + 1];
      return (
        <GradientOptionCell
          title={optionTitle(item)}
          onPress={() => {
            Keyboard.dismiss();
            onSelect(item);
          }}
          selected={selectedKey === key}
          separator={
            next !== undefined &&
            selectedKey !== key &&
            selectedKey !== optionKey(next)
          }
        />
      );
    },
    [shownOptions, selectedKey, onSelect, optionKey, optionTitle],
  );

  return (
    <LinearGradient style={styles.container} colors={['#F2F8FD', '#d2e1ef00']}>
      <View style={styles.body}>
        {search || note ? (
          <View style={styles.aboveList}>
            {search ? (
              <SearchBar
                value={searchFilter}
                placeholder={search.placeholder}
                onChangeText={setSearchFilter}
              />
            ) : (
              note
            )}
          </View>
        ) : null}
        <View style={styles.listCard}>
          <FlatList
            data={shownOptions}
            renderItem={renderItem}
            keyExtractor={optionKey}
            extraData={selectedKey}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
          />
        </View>
      </View>
      <ScreenHeaderCard cardHeight={cardHeight} />
      <ScreenHeader
        rects={rects}
        paddingHorizontal={paddingHorizontal}
        titleKey={titleKey}
        titleDomain={titleDomain}
        rightLabel={rightLabel}
        fadeStyle={headerFadeStyle}
      />
    </LinearGradient>
  );
}

const getStyles = (
  screenHeight: number,
  cardHeight: number,
  gap: number,
  bottomGap: number,
) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: 'rgb(238,244,249)',
    },
    body: {
      flex: 1,
      paddingTop: cardHeight + gap,
      paddingHorizontal: gap,
      paddingBottom: bottomGap,
    },
    aboveList: {
      marginHorizontal: gap,
      marginBottom: gap,
    },
    listCard: {
      flex: 1,
      backgroundColor: '#ffffff',
      borderRadius: SCREEN_CORNER_RADIUS
        ? SCREEN_CORNER_RADIUS * 0.64
        : screenHeight * CARD_HEADER_RADIUS_RATIO,
      borderCurve: 'continuous',
      overflow: 'hidden',
    },
  });

export default OptionListScreen;
