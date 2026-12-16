// The wallet funds Litecoin locally. The other two assets support pay-ins.
export const HOST_COIN = 'LTC';
export const PAY_IN_COINS = ['BTC', 'XMR'];
export const SWAP_COINS = [HOST_COIN, ...PAY_IN_COINS];

export const isSwapCoin = (coin: string) =>
  SWAP_COINS.includes(coin.toUpperCase());
