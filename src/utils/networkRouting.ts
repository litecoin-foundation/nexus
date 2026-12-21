import {getCountry, getLocales, getTimeZone} from 'react-native-localize';

// IANA zone.tab entries for RU, plus the legacy alias for Europe/Moscow.
// A UTC offset alone would also match many countries outside Russia.
const russianTimeZones = new Set([
  'Europe/Kaliningrad',
  'Europe/Moscow',
  'Europe/Kirov',
  'Europe/Volgograd',
  'Europe/Astrakhan',
  'Europe/Saratov',
  'Europe/Ulyanovsk',
  'Europe/Samara',
  'Asia/Yekaterinburg',
  'Asia/Omsk',
  'Asia/Novosibirsk',
  'Asia/Barnaul',
  'Asia/Tomsk',
  'Asia/Novokuznetsk',
  'Asia/Krasnoyarsk',
  'Asia/Irkutsk',
  'Asia/Chita',
  'Asia/Yakutsk',
  'Asia/Khandyga',
  'Asia/Vladivostok',
  'Asia/Ust-Nera',
  'Asia/Magadan',
  'Asia/Sakhalin',
  'Asia/Srednekolymsk',
  'Asia/Kamchatka',
  'Asia/Anadyr',
  'W-SU',
]);

export const USE_RUSSIAN_PROXY =
  getCountry() === 'RU' ||
  russianTimeZones.has(getTimeZone()) ||
  getLocales()[0]?.languageCode === 'ru';

// Only rewrite the request origin. Paths, signed queries and embedded
// callback URLs must survive byte-for-byte.
export const routeNexusApiUrl = (url: string) =>
  USE_RUSSIAN_PROXY
    ? url.replace(
        /^https:\/\/api\.nexuswallet\.com(?::443)?(?=[/?#]|$)/i,
        'https://apiru.nexuswallet.com',
      )
    : url;
