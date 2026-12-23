import React, {useEffect, useState} from 'react';
import {AppState} from 'react-native';
import {getCountry} from 'react-native-localize';
import Svg, {Path} from 'react-native-svg';

import {TRADE_COINS, TRADE_SYMBOLS} from '../../assets/icons/trade';

// Icon coverage only. Include buy-only markets and use the local trade pair
// where it differs from the system currency (e.g. ZAR in Namibia).
// https://chat-mobile.litecoin.com/hc/nexus-help-center/articles/1796634931-which-countries-are-supported-for-buying-and-selling-litecoin-857b1d45
type TradeCurrency = keyof typeof TRADE_SYMBOLS;
const regionsByCurrency: Record<TradeCurrency, string> = {
  AED: 'AE',
  ARS: 'AR',
  AUD: 'AU CC CX KI NF NR TV',
  BHD: 'BH',
  BRL: 'BR',
  BWP: 'BW',
  CAD: 'CA',
  CHF: 'CH LI',
  CLP: 'CL',
  COP: 'CO',
  CRC: 'CR',
  CZK: 'CZ',
  DKK: 'DK FO GL',
  DOP: 'DO',
  EUR: 'AD AT BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MT NL PM PT SI SK SM VA XK YT',
  GBP: 'GB GG IM JE SH',
  GHS: 'GH',
  GTQ: 'GT',
  HKD: 'HK',
  HNL: 'HN',
  HUF: 'HU',
  IDR: 'ID',
  ILS: 'IL PS',
  INR: 'IN',
  ISK: 'IS',
  JOD: 'JO',
  JPY: 'JP',
  KES: 'KE',
  KGS: 'KG',
  KRW: 'KR',
  KWD: 'KW',
  KZT: 'KZ',
  LKR: 'LK',
  MDL: 'MD',
  MXN: 'MX',
  MYR: 'MY',
  NGN: 'NG',
  NOK: 'NO SJ',
  NZD: 'CK NU NZ PN TK',
  OMR: 'OM',
  PAB: 'PA',
  PEN: 'PE',
  PHP: 'PH',
  PLN: 'PL',
  PYG: 'PY',
  QAR: 'QA',
  RON: 'RO',
  RWF: 'RW',
  SAR: 'SA',
  SEK: 'SE',
  SGD: 'BN SG',
  THB: 'TH',
  UGX: 'UG',
  USD: 'BQ BS EC FM GU KH MH MP PR PW SV TC TL US VG VI',
  UYU: 'UY',
  VND: 'VN',
  XOF: 'BF BJ CI SN',
  ZAR: 'LS NA SZ',
  ZMW: 'ZM',
};

const symbolsByRegion: Record<string, string> = {};
for (const currency of Object.keys(regionsByCurrency) as TradeCurrency[]) {
  for (const region of regionsByCurrency[currency].split(' ')) {
    symbolsByRegion[region] = TRADE_SYMBOLS[currency];
  }
}

const TradeIcon = ({size}: {size: number}) => {
  const [region, setRegion] = useState(getCountry);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        setRegion(getCountry());
      }
    });
    return () => subscription.remove();
  }, []);

  const symbol = symbolsByRegion[region] ?? TRADE_SYMBOLS.USD;
  return (
    <Svg width={size} height={size} viewBox="0 0 240 240">
      <Path d={TRADE_COINS + symbol} fill="#fff" fillRule="evenodd" />
    </Svg>
  );
};

export default TradeIcon;
