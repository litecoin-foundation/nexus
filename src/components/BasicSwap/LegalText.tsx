import React, {useMemo} from 'react';
import {Linking, StyleSheet, Text, View} from 'react-native';

import {
  diffTexts,
  parseMarkdown,
  type Block,
  type Inline,
} from '../../utils/basicswap/legalMarkdown';
import {colors} from '../../theme/basicswap';

const REMOVED_BG = '#FDE7E6';
const ADDED_BG = '#E3F6EC';

const Inlines: React.FC<{inlines: Inline[]}> = ({inlines}) => (
  <>
    {inlines.map((inline, index) => (
      <Text
        key={index}
        style={[
          inline.bold ? look.bold : null,
          inline.href ? look.link : null,
          inline.change === 'removed' ? look.removed : null,
          inline.change === 'added' ? look.added : null,
        ]}
        onPress={
          inline.href
            ? () => Linking.openURL(inline.href!).catch(() => {})
            : undefined
        }>
        {inline.text}
      </Text>
    ))}
  </>
);

const BlockView: React.FC<{block: Block}> = ({block}) => {
  switch (block.type) {
    case 'heading':
      return (
        <Text style={[look.heading, look[`h${block.level}`]]}>
          <Inlines inlines={block.inlines} />
        </Text>
      );
    case 'paragraph':
      return (
        <Text style={look.paragraph}>
          <Inlines inlines={block.inlines} />
        </Text>
      );
    case 'list':
      return (
        <View style={look.list}>
          {block.items.map((item, index) => (
            <View key={index} style={look.item}>
              <Text style={[look.paragraph, look.marker]}>{item.marker}</Text>
              <Text style={[look.paragraph, look.itemText]}>
                <Inlines inlines={item.inlines} />
              </Text>
            </View>
          ))}
        </View>
      );
    case 'table':
      return (
        <View style={look.table}>
          {[block.header, ...block.rows].map((row, rowIndex) => (
            <View
              key={rowIndex}
              style={[look.row, rowIndex === 0 ? look.headerRow : null]}>
              {row.map((cell, cellIndex) => (
                <Text
                  key={cellIndex}
                  style={[look.cell, rowIndex === 0 ? look.bold : null]}>
                  <Inlines inlines={cell} />
                </Text>
              ))}
            </View>
          ))}
        </View>
      );
  }
};

export const LegalMarkdown: React.FC<{text: string; testID?: string}> = ({
  text,
  testID,
}) => {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <View testID={testID}>
      {blocks.map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
    </View>
  );
};

export const LegalDiff: React.FC<{
  before: string;
  after: string;
  testID?: string;
}> = ({before, after, testID}) => {
  const changes = useMemo(() => diffTexts(before, after), [before, after]);
  return (
    <View testID={testID}>
      {changes.map((change, index) => (
        <Text key={index} style={[look.paragraph, look.change]}>
          <Inlines inlines={change.inlines} />
        </Text>
      ))}
    </View>
  );
};

const look = StyleSheet.create({
  heading: {
    marginTop: 16,
    marginBottom: 8,
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontWeight: '700',
  },
  h1: {fontSize: 20, lineHeight: 26},
  h2: {fontSize: 17, lineHeight: 23},
  h3: {fontSize: 15, lineHeight: 21},
  paragraph: {
    marginBottom: 10,
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    lineHeight: 21,
  },
  bold: {fontWeight: '700'},
  link: {color: colors.primary, textDecorationLine: 'underline'},
  removed: {
    backgroundColor: REMOVED_BG,
    color: colors.danger,
    textDecorationLine: 'line-through',
  },
  added: {backgroundColor: ADDED_BG, color: colors.text},
  list: {marginBottom: 10},
  item: {flexDirection: 'row'},
  marker: {width: 24, marginBottom: 4},
  itemText: {flex: 1, marginBottom: 4},
  table: {
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.track,
  },
  row: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.track,
  },
  headerRow: {borderTopWidth: 0, backgroundColor: colors.grayLight},
  cell: {
    flex: 1,
    padding: 6,
    color: colors.text,
    fontFamily: 'Satoshi Variable',
    fontSize: 13,
    lineHeight: 19,
  },
  change: {
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.track,
  },
});
