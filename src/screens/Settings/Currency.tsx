import React, {useState, useCallback} from 'react';
import {useTranslation} from 'react-i18next';

import OptionListScreen from '../../components/OptionListScreen';
import fiat from '../../assets/fiat';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setCurrencyCode} from '../../reducers/settings';
import {callRates} from '../../reducers/ticker';

type CurrencyCodeType = {
  name: string;
  key: string;
  symbol_native: string;
};

const currencyKey = (item: CurrencyCodeType) => item.key;
const currencyTitle = (item: CurrencyCodeType) =>
  `${item.name} (${item.symbol_native})`;
const currencyMatches = (item: CurrencyCodeType, query: string) =>
  item.name.toLowerCase().includes(query) ||
  item.key.toLowerCase().includes(query) ||
  item.symbol_native.toLowerCase().includes(query);

const Currency: React.FC = () => {
  const dispatch = useAppDispatch();
  const {t} = useTranslation('settingsTab');

  const {currencyCode} = useAppSelector(state => state.settings);
  const [selectedCurrency, setSelectedCurrency] = useState(currencyCode);

  const handleSelect = useCallback(
    (item: CurrencyCodeType): void => {
      setSelectedCurrency(item.key);
      dispatch(setCurrencyCode(item.key, item.symbol_native));
      dispatch(callRates());
    },
    [dispatch],
  );

  return (
    <OptionListScreen<CurrencyCodeType>
      titleKey="change_currency"
      titleDomain="settingsTab"
      rightLabel={selectedCurrency}
      options={fiat}
      optionKey={currencyKey}
      optionTitle={currencyTitle}
      selectedKey={selectedCurrency}
      onSelect={handleSelect}
      search={{placeholder: t('find_currency'), matches: currencyMatches}}
    />
  );
};

export default Currency;
