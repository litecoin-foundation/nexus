import React, {useState, useCallback, useContext} from 'react';
import {StyleSheet} from 'react-native';

import OptionListScreen from '../../components/OptionListScreen';
import explorers from '../../assets/explorers';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setExplorer} from '../../reducers/settings';

import TranslateText from '../../components/TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';

type ExplorerType = {
  name: string;
  key: string;
};

const explorerKey = (item: ExplorerType) => item.key;
const explorerTitle = (item: ExplorerType) => item.name;

const Explorer: React.FC = () => {
  const dispatch = useAppDispatch();

  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);

  const {defaultExplorer} = useAppSelector(state => state.settings);
  const [selectedExplorer, setSelectedExplorer] = useState(defaultExplorer);

  const handleSelect = useCallback(
    (item: ExplorerType): void => {
      setSelectedExplorer(item.key);
      dispatch(setExplorer(item.key));
    },
    [dispatch],
  );

  return (
    <OptionListScreen<ExplorerType>
      titleKey="change_block_explorer"
      titleDomain="settingsTab"
      options={explorers}
      optionKey={explorerKey}
      optionTitle={explorerTitle}
      selectedKey={selectedExplorer}
      onSelect={handleSelect}
      note={
        <TranslateText
          textKey="select_block_explorer_note"
          domain="settingsTab"
          textStyle={styles.noteText}
          maxSizeInPixels={SCREEN_HEIGHT * 0.017}
          numberOfLines={3}
        />
      }
    />
  );
};

const styles = StyleSheet.create({
  noteText: {
    color: '#484859',
    fontFamily: 'Satoshi Variable',
    fontStyle: 'normal',
    fontWeight: '600',
    fontSize: 14,
    textAlign: 'center',
  },
});

export default Explorer;
