import React, {
  useState,
  useEffect,
  useCallback,
  createContext,
  useContext,
  ReactNode,
  useMemo,
} from 'react';

import {
  GiftCardClient,
  Brand,
  InitiatePurchaseResponseData,
  PurchaseRequest,
  validateAmount,
} from '../../services/giftcards';
import {useAppSelector} from '../../store/hooks';

const GiftCardClientContext = createContext<GiftCardClient | null>(null);

interface GiftCardProviderProps {
  client: GiftCardClient | null;
  children: ReactNode;
}

export function GiftCardProvider({client, children}: GiftCardProviderProps) {
  return (
    <GiftCardClientContext.Provider value={client}>
      {children}
    </GiftCardClientContext.Provider>
  );
}

function useGiftCardClient(): GiftCardClient {
  const client = useContext(GiftCardClientContext);
  if (!client) {
    throw new Error('useGiftCardClient must be used within a GiftCardProvider');
  }
  return client;
}

interface UseMutationResult<TData, TVariables> {
  mutate: (variables: TVariables) => Promise<TData>;
  data: TData | null;
  loading: boolean;
  error: string | null;
  reset: () => void;
}

function useInitiatePurchaseGiftCard(): UseMutationResult<
  InitiatePurchaseResponseData,
  PurchaseRequest
> {
  const client = useGiftCardClient();
  const [data, setData] = useState<InitiatePurchaseResponseData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutate = useCallback(
    async (request: PurchaseRequest): Promise<InitiatePurchaseResponseData> => {
      setLoading(true);
      setError(null);
      try {
        const initiatePurchaseResponseData =
          await client.initiatePurchase(request);
        setData(initiatePurchaseResponseData);
        return initiatePurchaseResponseData;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to purchase';
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [client],
  );

  const reset = useCallback(() => {
    setData(null);
    setError(null);
  }, []);

  return {mutate, data, loading, error, reset};
}

export function usePurchaseFlow(brand: Brand) {
  const [amount, setAmount] = useState<number>(0);
  const currency = brand.currency;
  const [validation, setValidation] = useState<{
    valid: boolean;
    error?: string;
  }>({
    valid: false,
  });
  const {
    mutate: initiatePurchase,
    loading,
    error,
    data: initiateResponse,
    reset,
  } = useInitiatePurchaseGiftCard();

  const confirmedBalance = useAppSelector(
    state => state.balance.confirmedBalance,
  );
  const rates = useAppSelector(
    state => (state.ticker as any).rates as {[key: string]: number} | undefined,
  );

  // NOTE: if the rate is missing, the balance check will be skipped, and
  // the insufficient balance error would only surface later at payment time
  const availableBalanceFiat = useMemo(() => {
    const rate = rates?.[currency.toUpperCase()];
    if (!rate || !confirmedBalance) return undefined;
    return (Number(confirmedBalance) / 1e8) * rate;
  }, [confirmedBalance, rates, currency]);

  useEffect(() => {
    if (amount <= 0) {
      setValidation({valid: false, error: 'Enter an amount'});
      return;
    }
    setValidation(validateAmount(brand, amount, availableBalanceFiat));
  }, [brand, amount, availableBalanceFiat]);

  const submit = useCallback(async () => {
    if (!validation.valid) return null;

    return initiatePurchase({
      brand: brand.slug,
      amount,
      currency,
    });
  }, [brand, amount, currency, validation.valid, initiatePurchase]);

  const resetFlow = useCallback(() => {
    setAmount(0);
    reset();
  }, [reset]);

  return {
    amount,
    setAmount,
    currency,
    validation,
    submit,
    loading,
    error,
    initiateResponse,
    resetFlow,
  };
}
