import React, {useState, useCallback} from 'react';
import {useTranslation} from 'react-i18next';

import OptionListScreen from '../../components/OptionListScreen';
import languages from '../../assets/languages';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setLanguage} from '../../reducers/settings';

type LangT = {
  code: string;
  tag: string;
  name: string;
};

const languageKey = (item: LangT) => item.code;
const languageTitle = (item: LangT) => item.name;
const languageMatches = (item: LangT, query: string) =>
  item.name.toLowerCase().includes(query) ||
  item.code.toLowerCase().includes(query);

const Language: React.FC = () => {
  const dispatch = useAppDispatch();
  const {t} = useTranslation('settingsTab');

  const {languageCode} = useAppSelector(state => state.settings);
  const [selectedLang, setSelectedLang] = useState(languageCode);

  const handleSelect = useCallback(
    (item: LangT): void => {
      setSelectedLang(item.code);
      dispatch(setLanguage(item.code, item.tag));
    },
    [dispatch],
  );

  return (
    <OptionListScreen<LangT>
      titleKey="change_lang"
      titleDomain="settingsTab"
      rightLabel={selectedLang.toUpperCase()}
      options={languages}
      optionKey={languageKey}
      optionTitle={languageTitle}
      selectedKey={selectedLang}
      onSelect={handleSelect}
      search={{placeholder: t('find_language'), matches: languageMatches}}
    />
  );
};

export default Language;
