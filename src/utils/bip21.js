// BIP21 library from: https://github.com/bitcoinjs/bip21
// Copyright (c) 2018 bitcoinjs

import qs from 'qs';

const decode = (uri, urnScheme) => {
  urnScheme = urnScheme || 'litecoin';
  var urnSchemeActual = uri.slice(0, urnScheme.length).toLowerCase();
  if (urnSchemeActual !== urnScheme || uri.charAt(urnScheme.length) !== ':') {
    throw new Error('Invalid BIP21 URI: ' + uri);
  }

  var split = uri.indexOf('?');
  var address = uri.slice(
    urnScheme.length + 1,
    split === -1 ? undefined : split,
  );
  var query = split === -1 ? '' : uri.slice(split + 1);
  var options = qs.parse(query);

  if (options.amount) {
    options.amount = Number(options.amount);
    if (!isFinite(options.amount)) {
      throw new Error('Invalid amount');
    }
    if (options.amount < 0) {
      throw new Error('Invalid amount');
    }
  }

  return {address: address, options: options};
};

export const decodeBIP21 = uri => {
  return decode(uri, 'litecoin');
};
