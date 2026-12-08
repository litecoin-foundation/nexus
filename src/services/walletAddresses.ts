import {
  WalletKitAddressType,
  walletKitListAddresses,
} from 'react-native-nitro-lndltc';

import type {ISelectedAccountNames} from '../reducers/wallets';

export interface WalletAddress {
  address: string;
  balance: bigint;
  isInternal: boolean;
  isMweb: boolean;
}

export const listWalletAddresses = async ({
  ltcAccount,
  mwebAccount,
}: ISelectedAccountNames): Promise<WalletAddress[]> => {
  const accountNames = [...new Set([ltcAccount, mwebAccount])];
  const addressLists = await Promise.all(
    accountNames.map(async accountName => {
      const {accountWithAddresses} = await walletKitListAddresses({
        accountName,
      });
      return accountWithAddresses.filter(
        account => account.name === accountName,
      );
    }),
  );

  const addresses = new Map<string, WalletAddress>();
  for (const account of addressLists.flat()) {
    const isMweb = account.addressType === WalletKitAddressType.MWEB;
    for (const {address, balance, isInternal} of account.addresses) {
      if (address) {
        addresses.set(address, {address, balance, isInternal, isMweb});
      }
    }
  }

  return [...addresses.values()].sort(
    (a, b) =>
      Number(a.isMweb) - Number(b.isMweb) ||
      Number(a.isInternal) - Number(b.isInternal) ||
      a.address.localeCompare(b.address),
  );
};
