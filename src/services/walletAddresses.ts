import {
  getTransactions,
  OutputScriptType,
  WalletKitAddressType,
  walletKitListAddresses,
} from 'react-native-nitro-lndltc';

import type {ISelectedAccountNames} from '../reducers/wallets';

export interface WalletAddress {
  address: string;
  balance: bigint;
  isInternal: boolean;
  isMweb: boolean;
  used: boolean;
}

export const listExposedAddresses = async (
  account?: string,
): Promise<Set<string>> => {
  const {transactions} = await getTransactions({account});
  const outputAddresses = new Map<string, string>();
  const exposed = new Set<string>();
  for (const tx of transactions) {
    for (const {address, outputIndex, outputType} of tx.outputDetails) {
      if (!address || outputType === OutputScriptType.SCRIPT_TYPE_MWEB) {
        continue;
      }
      if (outputType === OutputScriptType.SCRIPT_TYPE_WITNESS_V1_TAPROOT) {
        exposed.add(address);
      } else {
        outputAddresses.set(`${tx.txHash}:${outputIndex}`, address);
      }
    }
  }
  for (const tx of transactions) {
    for (const {outpoint} of tx.previousOutpoints) {
      const address = outputAddresses.get(outpoint);
      if (address) {
        exposed.add(address);
      }
    }
  }
  return exposed;
};

export const listWalletAddresses = async ({
  ltcAccount,
  mwebAccount,
}: ISelectedAccountNames): Promise<WalletAddress[]> => {
  const accountNames = [...new Set([ltcAccount, mwebAccount])];
  const [addressLists, exposed] = await Promise.all([
    Promise.all(
      accountNames.map(async accountName => {
        const {accountWithAddresses} = await walletKitListAddresses({
          accountName,
        });
        return accountWithAddresses.filter(
          account => account.name === accountName,
        );
      }),
    ),
    listExposedAddresses(ltcAccount),
  ]);

  const addresses = new Map<string, WalletAddress>();
  for (const account of addressLists.flat()) {
    const isMweb = account.addressType === WalletKitAddressType.MWEB;
    for (const {address, balance, isInternal} of account.addresses) {
      if (address) {
        addresses.set(address, {
          address,
          balance,
          isInternal,
          isMweb,
          used: exposed.has(address),
        });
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
