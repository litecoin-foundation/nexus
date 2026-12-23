import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';

import OptionListScreen from '../../components/OptionListScreen';
import fiat from '../../assets/fiat';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setCurrencyCode} from '../../reducers/settings';
import {callRates} from '../../reducers/ticker';

type CurrencyCodeType = (typeof fiat)[number];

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

  const selectedCurrency = useAppSelector(state => state.settings.currencyCode);

  const handleSelect = useCallback(
    (item: CurrencyCodeType): void => {
      dispatch(setCurrencyCode(item.key));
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
