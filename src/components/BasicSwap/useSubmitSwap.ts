import {useEffect, useRef, useState} from 'react';
import {CommonActions, StackActions} from '@react-navigation/native';
import type {StackScreenProps} from '@react-navigation/stack';
import {AddressType, newAddress} from 'react-native-nitro-lndltc';

import {
  createDeposit,
  confirmedSpend,
  fundingFeeRate,
  recordLeases,
  recordSigning,
  removeRequest,
  releasePrevouts,
  requestSwap,
  selectAndLeasePrevouts,
  serialisePrevout,
  rememberAddress,
} from '../../services/basicswap';
import {withDeadline} from '../../services/basicswap/deadline';
import {notifySwapProblem} from '../../services/basicswap/notify';
import {shortId} from '../../utils/basicswap/format';
import {stringifyRpc} from '../../utils/basicswap/json';
import {triggerLightFeedback} from '../../utils/haptic';
import type {
  BasicSwapStackParamList,
  NexusSwapStackParamList,
} from '../../navigation/types';
import {HOST_COIN} from '../../services/basicswap/coins';
import type {useSwapMarket, useSwapQuote} from './useSwapQuote';
import {useSwapAuthorization} from './useSwapAuthorization';

// A failure to save the address must not turn a submitted swap into a retry.
const keepAddress = (coin: string, address: string) => {
  try {
    rememberAddress(coin, address);
  } catch {}
};

export const useSubmitSwap = (
  {navigation, route}: StackScreenProps<NexusSwapStackParamList, 'ReviewSwap'>,
  market: ReturnType<typeof useSwapMarket>,
  pricing: ReturnType<typeof useSwapQuote>,
  canSubmit: boolean,
) => {
  const {order} = route.params;
  const {
    sendCoin,
    receiveCoin,
    amountFrom,
    amountTo,
    receiveAddress,
    refundAddress,
  } = order;
  const payIn = sendCoin !== HOST_COIN;
  const {ltcAccount, isHwWallet} = market;
  const {quote, receiveFeeBps, recheckFunding} = pricing;
  const [requestId, setRequestId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const terms = stringifyRpc([
    order,
    canSubmit,
    isHwWallet,
    ltcAccount,
    quote,
    receiveFeeBps,
  ]);
  const {authorize, prompt} = useSwapAuthorization(terms);

  // Keep the review alive while a request is being recorded or rolled back.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', event => {
        if (submitting.current) event.preventDefault();
      }),
    [navigation],
  );

  // Push onto the originating tab's stack before uncovering it. Back from
  // the detail returns to the cleared form without reopening the review.
  const complete = (
    result: BasicSwapStackParamList['RequestDetail' | 'PayInDetail'],
  ) => {
    submitting.current = false;
    const {form} = route.params;
    navigation.dispatch({
      ...CommonActions.setParams({submitted: true}),
      ...form,
    });
    const detail = 'depositId' in result ? 'PayInDetail' : 'RequestDetail';
    navigation.dispatch({
      ...StackActions.push(detail, result),
      target: form.target,
    });
    navigation.goBack();
  };

  const submit = async () => {
    if (!canSubmit || submitting.current || requestId) return;
    if (!payIn && !(await authorize())) return;
    submitting.current = true;
    triggerLightFeedback();
    setError('');
    setBusy(true);
    try {
      const currentFunding = recheckFunding();
      if (payIn) {
        let destination = receiveAddress;
        if (receiveCoin === HOST_COIN) {
          const receive = await withDeadline(
            newAddress({
              type: AddressType.WITNESS_PUBKEY_HASH,
              account: ltcAccount,
            }),
            'NewAddress',
          );
          if (!receive?.address) {
            throw new Error('Could not get a receive address');
          }
          destination = receive.address;
        }
        const deposit = createDeposit({
          coin_from: sendCoin,
          amount_from: amountFrom,
          coin_to: receiveCoin,
          min_amount_to: amountTo,
          refund_address: refundAddress,
          address_to: destination,
        });
        keepAddress(sendCoin, refundAddress);
        if (receiveCoin !== HOST_COIN) keepAddress(receiveCoin, receiveAddress);
        complete({depositId: deposit.deposit_id});
        return;
      }
      // Change and, if the swap fails, the whole refund come back here rather
      // than to a module key, so it is one of ours.
      const change = await withDeadline(
        newAddress({
          type: AddressType.WITNESS_PUBKEY_HASH,
          account: ltcAccount,
        }),
        'NewAddress',
      );
      if (!change?.address) {
        throw new Error('Could not get a change address');
      }

      if (!currentFunding.outputs) {
        throw new Error('Could not size the swap');
      }
      const spendSat = confirmedSpend(
        currentFunding.outputs,
        amountFrom,
        quote && quote.feeBps > 0 ? quote.feeSats : 0n,
      );
      const feeRate = await fundingFeeRate(currentFunding.outputs);
      const prevouts = await selectAndLeasePrevouts(
        currentFunding.outputs,
        isHwWallet,
        ltcAccount,
      );

      let rv;
      try {
        rv = await requestSwap({
          coin_from: HOST_COIN,
          coin_to: receiveCoin,
          amount_from: amountFrom,
          amount_to: amountTo,
          address_to: receiveAddress,
          change_address: change.address,
          outputs: prevouts.map(serialisePrevout),
        });
      } catch (e) {
        // The coins are locked and nothing is tracking them yet.
        await releasePrevouts(prevouts);
        throw e;
      }
      if (rv.error) {
        await releasePrevouts(prevouts);
        throw new Error(rv.error);
      }
      try {
        recordLeases(rv.request_id, prevouts);
        await recordSigning(
          rv.request_id,
          prevouts,
          change.address,
          spendSat,
          feeRate,
        );
      } catch (e) {
        try {
          await removeRequest(rv.request_id, prevouts);
        } catch (cleanupError) {
          const message =
            `Could not finish setting up request ${shortId(rv.request_id)} (${(e as Error).message}). ` +
            `Cleanup failed (${(cleanupError as Error).message}). Your coins may still be reserved. Check Requests before trying again.`;
          setRequestId(rv.request_id);
          setError(message);
          await notifySwapProblem(message).catch(() => undefined);
          throw new Error(message);
        }
        throw e;
      }
      keepAddress(receiveCoin, receiveAddress);
      complete({requestId: rv.request_id});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const viewRequest = requestId ? () => complete({requestId}) : undefined;
  return {submit, error, busy, viewRequest, prompt};
};
