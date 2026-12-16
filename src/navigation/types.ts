import {NavigatorScreenParams} from '@react-navigation/native';
import type {SupportArticle} from '../services/support';
import type {SwapOrder} from '../components/BasicSwap/useSwapQuote';

export type RootStackParamList = {
  Loading: undefined;
  AuthStack: undefined;
  Onboarding: undefined;
  NewWalletStack: undefined;
};

export type AuthStackParamList = {
  Auth: undefined;
  Forgot: undefined;
  ChangePincode: undefined;
};

export type AlertsStackParamList = {
  Alert: undefined;
  Dial: {identifier: string};
};

// Only these routes share the Swaps tab and its glass navigation.
export type BasicSwapStackParamList = {
  CreateSwap: {scanData?: string; submitted?: boolean} | undefined;
  SwapList: undefined;
  SwapDetail: {swapId: string};
  RequestList: undefined;
  RequestDetail: {requestId: string};
  PayInDetail: {depositId: string};
};

export type NexusSwapStackParamList = {
  ReviewSwap: {
    order: SwapOrder;
    form: {source: string; target: string};
    account: string;
    slippage: string | null;
  };
  AddressList: undefined;
  CoinAddresses: {coin: string; scanData?: string};
  MbsxSettings: undefined;
  ElectrumServers: {coin: string};
  ElectrumServer: {coin: string; index: number};
  CoinRateServices: undefined;
  MbsxTerms: undefined;
  MbsxPrivacy: undefined;
  MbsxDisclaimer: undefined;
  MbsxDebug: undefined;
};

// the shop's account drawer wraps only the shop screen
export type ShopDrawerParamList = {
  NexusShopScreen: {section?: string} | undefined;
};

// transparent stack inside the Main route: the shop and the transaction
// search present over the live wallet so their hand-offs can play against it
export type MainStackParamList = {
  MainScreen: {
    scanData?: string;
    isInitial?: boolean;
    // NOTE: with isInitial: open the transaction search over the reset wallet
    openSearch?: boolean;
    activeCard?: number;
    shopScreen?: string;
  };
  NexusShop:
    | (NavigatorScreenParams<ShopDrawerParamList> & {headerOrigin?: number})
    | undefined;
  NexusSwap:
    | (NavigatorScreenParams<BasicSwapStackParamList> & {headerOrigin?: number})
    | undefined;
  SearchTransaction:
    | {
        openFilter?: string;
      }
    | undefined;
};

export type NewWalletStackParamList = {
  Main: NavigatorScreenParams<MainStackParamList>;
  SettingsStack: undefined;
  NexusShopStack: undefined;
  NexusSwapStack: NavigatorScreenParams<NexusSwapStackParamList>;
  AlertsStack: undefined;
  Scan: {
    returnRoute: string;
    returnScreen?: string;
  };
  WebPage: {
    uri: string;
    observeURL?: string;
    returnRoute?: string;
  };
  ConfirmSend: {
    sendAll?: boolean;
  };
  SuccessSend: {
    txid: string;
    amount: number;
    toAddress: string;
  };
  ConfirmBuy: {
    [key: string]: any;
  };
  ConfirmBuyOnramper: {
    [key: string]: any;
  };
  ConfirmSell: {
    [key: string]: any;
  };
  ConfirmSellOnramper: {
    [key: string]: any;
  };
  ConfirmConvert: {
    isRegular: boolean;
    regularAmount: string;
    privateAmount: string;
    regularConfirmedBalance: string;
    privateConfirmedBalance: string;
  };
  SuccessConvert: {
    txid: string;
    amount: number;
    isRegular: boolean;
  };
};

export type OnboardingStackParamList = {
  Initial: undefined;
  InitialWithSeed: {
    existingSeed: string;
  };
  Pin: undefined;
  RecoverPin: undefined;
  Generate: undefined;
  Verify: undefined;
  Recover:
    | {
        existingSeed?: string;
      }
    | undefined;
  Biometric: undefined;
  Welcome: undefined;
};

export type SettingsStackParamList = {
  Settings: {
    updateHeader?: boolean;
  };
  WalletAddresses: undefined;
  ChangePincode: undefined;
  Seed: undefined;
  RootKey: undefined;
  About: undefined;
  Currency: undefined;
  Explorer: undefined;
  Language: undefined;
  Products: undefined;
  Scan: {
    returnRoute: string;
    returnScreen?: string;
  };
  Import: {
    scanData?: string;
  };
  ImportSuccess: {
    txHash: string;
  };
  ImportDeeplink: {
    scanData?: string;
  };
  RecoverLitewallet: undefined;
  Support: undefined;
  SupportArticle: {article: SupportArticle};
  SupportChat: undefined;
  ResetWallet: undefined;
  RescanWallet: undefined;
  TestPayment: undefined;
  TestMigration: undefined;
  Tor: undefined;
  ExportElectrum: undefined;
};
