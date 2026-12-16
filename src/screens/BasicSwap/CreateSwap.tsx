import React, {useContext, useEffect, useRef, useState} from 'react';
import {Keyboard, StyleSheet, View} from 'react-native';
import type {CompositeScreenProps} from '@react-navigation/native';
import type {StackScreenProps} from '@react-navigation/stack';
import SwapAddressField from '../../components/BasicSwap/SwapAddressField';
import SwapAmountCard from '../../components/BasicSwap/SwapAmountCard';
import SwapFormScrollView from '../../components/BasicSwap/SwapFormScrollView';
import BlueButtonV2 from '../../components/ButtonsV2/BlueButtonV2';
import Glass from '../../components/Wrappers/Glass';
import {
  SwapView,
  SwapImage,
  SwapText,
  SwapTouch,
} from '../../components/BasicSwap/SwapLayout';
import {ScreenSizeContext} from '../../context/screenSize';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {setLastCoin} from '../../reducers/basicswapAddresses';
import {useSavedAddresses} from '../../components/BasicSwap/useSavedAddresses';
import {
  getSwapFundingOutputs,
  addressErrorText,
} from '../../services/basicswap';
import {colors, getMbsxStyles} from '../../theme/basicswap';
import type {
  BasicSwapStackParamList,
  NewWalletStackParamList,
} from '../../navigation/types';
import {
  coinString,
  useSwapAmounts,
  type AmountSide,
  type AmountUnit,
} from '../../components/BasicSwap/useSwapAmounts';
import {
  CHAIN_FEE_RESERVE,
  swapFeeSats,
  useSwapMarket,
  useSwapQuote,
} from '../../components/BasicSwap/useSwapQuote';
import {HOST_COIN, PAY_IN_COINS} from '../../services/basicswap/coins';
import {plainAddress, typedAmount} from '../../utils/basicswap/format';

type Props = CompositeScreenProps<
  StackScreenProps<BasicSwapStackParamList, 'CreateSwap'>,
  StackScreenProps<NewWalletStackParamList>
>;
const CreateSwap: React.FC<Props> = ({navigation, route}) => {
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getMbsxStyles(SCREEN_HEIGHT);

  const lastCoin = useAppSelector(state => state.mbsxAddresses.lastCoin);
  const fixedRate = useAppSelector(
    state => state.settings.swapMarketRate !== false,
  );
  const [coinTo, setCoinTo] = useState('');
  const [payIn, setPayIn] = useState(false);
  const [buyCoin, setBuyCoin] = useState(HOST_COIN);
  const [buyAddress, setBuyAddress] = useState('');
  const [addressTo, setAddressTo] = useState('');
  const [error, setError] = useState('');
  const [receiveFeeBps, setReceiveFeeBps] = useState(0);
  const sendCoin = payIn ? coinTo : HOST_COIN;
  const receiveCoin = payIn ? buyCoin : coinTo;
  const buysToHost = !payIn || buyCoin === HOST_COIN;
  const market = useSwapMarket(sendCoin, receiveCoin);
  const {
    offeredCoins,
    balances,
    priceFrom,
    priceTo,
    prices,
    pricesFor,
    currency,
    slippage,
    slippageLabel,
  } = market;
  const sendCoins = [HOST_COIN, ...offeredCoins];
  const receiveCoins = payIn
    ? [HOST_COIN, ...offeredCoins].filter(coin => coin !== sendCoin)
    : offeredCoins;
  const fromId = payIn ? 'mbsx-coin' : 'mbsx-send';
  const toId = payIn ? 'mbsx-buy' : 'mbsx-coin';
  const {
    amounts,
    setAmount,
    recalculate,
    reset: resetAmounts,
  } = useSwapAmounts(
    priceFrom > 0 ? String(priceFrom) : undefined,
    priceTo > 0 ? String(priceTo) : undefined,
    1 - (1 - slippage) * (1 - receiveFeeBps / 10000),
    currency,
    fixedRate,
  );
  const typeAmount =
    (side: AmountSide, unit: AmountUnit) => (value: string) => {
      const amount = typedAmount(value);
      if (amount !== null) {
        setAmount(side, unit, amount);
      }
    };
  const coinChosen = coinTo !== '';
  const amountFrom = amounts.fromCoin;
  const amountTo = amounts.toCoin;
  const order = {
    sendCoin,
    receiveCoin,
    amountFrom,
    amountTo,
    receiveAddress: payIn ? buyAddress : addressTo,
    refundAddress: payIn ? addressTo : '',
  };
  const {
    canGetOffers,
    recheckFunding,
    sendUnits,
    receiveUnits,
    refundInvalid,
    receiverInvalid,
    blockNote,
    spendNote,
    receiveFeeBps: currentFee,
  } = useSwapQuote(order, market);
  const addressInvalid = payIn ? refundInvalid : receiverInvalid;
  useEffect(() => {
    setReceiveFeeBps(0);
  }, [sendCoin, receiveCoin]);
  useEffect(() => {
    // A partial amount can temporarily have no quote. Keep the last known
    // receive fee for this pair until another funding preview arrives.
    if (currentFee !== null) setReceiveFeeBps(currentFee);
  }, [currentFee, sendCoin, receiveCoin]);
  const dispatch = useAppDispatch();
  const [savedAddresses] = useSavedAddresses(coinTo);
  const [savedBuyAddresses] = useSavedAddresses(buyCoin);

  // Returning from review preserves edits. Only a successful request or
  // deposit consumes this form.
  useEffect(() => {
    if (!route.params?.submitted) return;
    resetAmounts();
    setAddressTo('');
    setBuyAddress('');
    navigation.setParams({submitted: undefined});
  }, [route.params?.submitted, navigation, resetAmounts]);

  // Scan pops back onto this screen with the result in params.
  const scanned = route.params?.scanData;
  const scanFor = useRef<'to' | 'buy'>('to');
  const addressFilledFor = useRef('');
  useEffect(() => {
    if (scanned) {
      if (scanFor.current === 'buy') {
        setBuyAddress(plainAddress(scanned));
      } else {
        setAddressTo(plainAddress(scanned));
        addressFilledFor.current = coinTo;
      }
      navigation.setParams({scanData: undefined});
    }
  }, [scanned, coinTo, navigation]);

  useEffect(() => {
    if (payIn || !coinTo || addressFilledFor.current === coinTo) {
      return;
    }
    const last = savedAddresses[0]?.address;
    if (!last) {
      return;
    }
    addressFilledFor.current = coinTo;
    setAddressTo(last);
  }, [coinTo, payIn, savedAddresses]);

  // A saved selection can belong to a previous version or a disabled coin.
  useEffect(() => {
    if (lastCoin && !PAY_IN_COINS.includes(lastCoin)) {
      dispatch(setLastCoin(''));
    } else if (!payIn && !coinTo && offeredCoins.includes(lastCoin)) {
      setCoinTo(lastCoin);
    }
    if (!market.info) return;
    if (coinTo && !offeredCoins.includes(coinTo)) {
      setCoinTo('');
      setAddressTo('');
      addressFilledFor.current = '';
      resetAmounts();
    }
    if (buyCoin !== HOST_COIN && !offeredCoins.includes(buyCoin)) {
      setBuyCoin(HOST_COIN);
      setBuyAddress('');
      resetAmounts();
    }
  }, [
    coinTo,
    buyCoin,
    lastCoin,
    payIn,
    market.info,
    offeredCoins,
    resetAmounts,
    dispatch,
  ]);

  const recalculateFor = (send: string, receive: string) => {
    const next = pricesFor(send, receive);
    // An amount typed before the first selection belongs to that coin.
    const replacingCoin = receiveCoin !== '' && receive !== receiveCoin;
    recalculate(
      next.from > 0 ? String(next.from) : undefined,
      next.to > 0 ? String(next.to) : undefined,
      replacingCoin,
      next.reference ? 'USD' : (prices?.currency ?? 'USD'),
    );
  };

  // The primary address is a destination for LTC sends, but a refund
  // address for external pay-ins. Never carry it across that boundary.
  const changePair = (send: string, receive: string, reverse = false) => {
    if (send === sendCoin && receive === receiveCoin) return;
    const external = send !== HOST_COIN;
    const nextCoin = external ? send : receive;
    if (external !== payIn || nextCoin !== coinTo) {
      setAddressTo('');
      addressFilledFor.current = '';
    }
    if (external !== payIn || receive !== receiveCoin) setBuyAddress('');
    setPayIn(external);
    setCoinTo(nextCoin);
    setBuyCoin(external ? receive : HOST_COIN);
    setError('');
    if (nextCoin && nextCoin !== lastCoin) dispatch(setLastCoin(nextCoin));
    if (reverse || external !== payIn) resetAmounts();
    else recalculateFor(send, receive);
  };

  const selectCoin = (side: AmountSide, coin: string) => {
    if (side === 'to') {
      changePair(sendCoin, coin);
    } else if (coin === HOST_COIN) {
      changePair(coin, receiveCoin === HOST_COIN ? sendCoin : receiveCoin);
    } else {
      changePair(
        coin,
        receiveCoin && coin !== receiveCoin ? receiveCoin : HOST_COIN,
      );
    }
  };
  const flip = () => {
    Keyboard.dismiss();
    const nextSend = sendCoins.includes(receiveCoin) ? receiveCoin : '';
    changePair(
      nextSend,
      sendCoin || (nextSend === HOST_COIN ? '' : HOST_COIN),
      true,
    );
  };
  const scanAddress = (target: 'to' | 'buy') => {
    scanFor.current = target;
    navigation.navigate('Scan', {
      returnRoute: 'NexusSwap',
      returnScreen: 'CreateSwap',
    });
  };

  const manageAddresses = (coin: string) =>
    navigation.navigate('NexusSwapStack', {
      screen: 'CoinAddresses',
      params: {coin},
    });

  const fillHalf = () => {
    if (balances)
      setAmount(
        'from',
        'coin',
        coinString(Number(balances.spendable / 2n) / 1e8),
      );
  };
  const fillMax = () => {
    if (!balances) {
      return;
    }
    const probe = coinString(Number(balances.spendable) / 1e8);
    const maxFunding =
      probe && receiveCoin
        ? getSwapFundingOutputs(HOST_COIN, receiveCoin, probe)
        : null;
    const feeSats =
      maxFunding && !maxFunding.error ? swapFeeSats(maxFunding.outputs) : 0n;
    const room = balances.spendable - feeSats - CHAIN_FEE_RESERVE;
    setAmount('from', 'coin', coinString(Number(room > 0n ? room : 0n) / 1e8));
  };
  const spendableLabel = balances
    ? coinString(Number(balances.spendable) / 1e8) || '0'
    : undefined;

  const review = () => {
    if (!canGetOffers) return;
    try {
      recheckFunding();
      Keyboard.dismiss();
      setError('');
      navigation.navigate('NexusSwapStack', {
        screen: 'ReviewSwap',
        params: {
          order,
          form: {source: route.key, target: navigation.getState().key},
          account: market.ltcAccount,
          slippage: fixedRate ? slippageLabel : null,
        },
      });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const reviewLabel = () => {
    if (!market.running) return 'Starting swaps…';
    if (!market.connected || !market.info?.connected) return 'Connecting…';
    if (!amountFrom && !amountTo) return 'Enter an amount';
    if (!coinChosen) return 'Select a coin';
    if (!sendUnits || !receiveUnits) return 'Enter an amount';
    if (spendNote) return 'Insufficient balance';
    if (!addressTo && payIn) return 'Enter a refund address';
    if (!addressTo || (!buysToHost && !buyAddress))
      return 'Enter a receive address';
    return 'Review swap';
  };
  return (
    <View style={styles.container}>
      <SwapFormScrollView
        action={
          <BlueButtonV2
            testID="mbsx-submit"
            textValue={reviewLabel()}
            onPress={review}
            disabled={!canGetOffers}
          />
        }>
        <SwapView>
          <SwapAmountCard
            side="from"
            id={fromId}
            coin={sendCoin}
            amount={amountFrom}
            fiat={amounts.fromUsd}
            currency={currency}
            balance={!payIn ? spendableLabel : undefined}
            onHalf={!payIn ? fillHalf : undefined}
            onMax={!payIn ? fillMax : undefined}
            coins={sendCoins}
            onPick={coin => selectCoin('from', coin)}
            onAmount={typeAmount('from', 'coin')}
            onFiat={typeAmount('from', 'usd')}
          />
          <SwapTouch
            flip
            testID="mbsx-flip"
            accessibilityRole="button"
            accessibilityLabel="Reverse swap direction"
            style={look.flipWrap}
            onPress={flip}>
            <Glass radius={23} intensity={22} scheme="light" style={look.flip}>
              <SwapImage
                source={require('../../assets/icons/switch-arrow.png')}
                style={look.flipIcon}
              />
            </Glass>
          </SwapTouch>
          <SwapAmountCard
            side="to"
            id={toId}
            coin={receiveCoin}
            amount={amountTo}
            fiat={amounts.toUsd}
            currency={currency}
            balance={payIn && buysToHost ? spendableLabel : undefined}
            coins={receiveCoins}
            onPick={coin => selectCoin('to', coin)}
            onAmount={typeAmount('to', 'coin')}
            onFiat={typeAmount('to', 'usd')}
          />
        </SwapView>
        {!payIn && balances && balances.unconfirmed > 0n ? (
          <SwapText style={look.note}>
            {`${coinString(Number(balances.unconfirmed) / 1e8)} ${HOST_COIN} unconfirmed`}
          </SwapText>
        ) : null}
        {spendNote ? (
          <SwapText testID="mbsx-spend-note" style={styles.error}>
            {spendNote}
          </SwapText>
        ) : null}

        {coinChosen ? (
          <SwapAddressField
            coin={coinTo}
            refund={payIn}
            address={addressTo}
            saved={savedAddresses}
            onChange={value => {
              addressFilledFor.current = coinTo;
              setAddressTo(value);
            }}
            error={
              addressInvalid ? addressErrorText(coinTo, addressTo) : undefined
            }
            onManage={() => manageAddresses(coinTo)}
            onScan={() => scanAddress('to')}
          />
        ) : null}
        {!buysToHost ? (
          <SwapAddressField
            buy
            coin={buyCoin}
            address={buyAddress}
            saved={savedBuyAddresses}
            onChange={setBuyAddress}
            error={
              receiverInvalid
                ? addressErrorText(buyCoin, buyAddress)
                : undefined
            }
            onManage={() => manageAddresses(buyCoin)}
            onScan={() => scanAddress('buy')}
          />
        ) : null}

        {blockNote !== '' ? (
          <SwapText testID="mbsx-bridge-note" style={styles.rowMessage}>
            {blockNote}
          </SwapText>
        ) : null}
        {error !== '' ? (
          <SwapText testID="mbsx-error" style={styles.error}>
            {error}
          </SwapText>
        ) : null}
      </SwapFormScrollView>
    </View>
  );
};

const look = StyleSheet.create({
  flipWrap: {
    alignSelf: 'center',
    zIndex: 2,
    marginVertical: -18,
  },
  flip: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    boxShadow: [
      {offsetX: 0, offsetY: 3, blurRadius: 12, color: 'rgba(26, 56, 98, 0.16)'},
    ],
  },
  flipIcon: {
    width: 21,
    height: 21,
    tintColor: colors.primary,
    resizeMode: 'contain',
  },
  note: {
    fontFamily: 'Satoshi Variable',
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
});

export default CreateSwap;
