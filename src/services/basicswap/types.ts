export type SwapSummary = {
  id: string;
  request_id: string;
  created_at: string;
  state: string;
  coin_from: string;
  coin_to: string;
  // Decimal strings in whole coins, matching getSwapInfo.
  amount_from: string;
  amount_to: string;
  amount_receive_after_fees?: string;
  kind?: OfferKind;
  initiating: boolean;
  participating: boolean;
};

export type SwapRequestSummary = {
  id: string;
  created_at: string;
  expire_at: string;
  state: string;
  coin_from: string;
  coin_to: string;
  amount_from: string;
  min_amount_to: string;
};

export type Deposit = {
  deposit_id: string;
  coin: string;
  address: string;
  state: string;
  amount_due: string;
  received: string;
  unconfirmed: string;
  confirms?: bigint;
  confirms_needed?: bigint;
  cancelled: boolean;
  remaining: string;
  payable: boolean;
  refund_address: string;
  refund_address_open: boolean;
  // Absent on a RECOVERED pay-in until a request names them
  coin_to?: string;
  min_amount_to?: string;
  address_to?: string;
  created_at: bigint;
  expire_at: bigint;
  request_id?: string;
  sweep_txid?: string;
};

export type OffersEstimate = {
  state: 'waiting' | 'answered' | 'none';
  num_private?: bigint;
  num_providers?: bigint;
  num_bridged?: bigint;
  num_below_minimum?: bigint;
};

// Integers cross from the module as int64 and arrive as bigint, so these are
// not numbers and cannot be mixed with one.
export type MbsxFee = {
  desc: string;
  bps: bigint;
  amount: string;
  coin?: string;
  paid_by?: 'APP' | 'PROVIDER';
};

// Absent without a fee schedule; fees_bps counts the fees in both coins.
export type MbsxSwapFees = {
  fees?: MbsxFee[];
  fees_coin?: string;
  fees_total?: string;
  fees_receive_coin?: string;
  fees_receive_total?: string;
  fees_bps?: bigint;
  nominal_fee_bps?: bigint;
  fees_raised?: boolean;
};

export type OfferKind = 'PRIVATE' | 'BRIDGED';

// The provider behind a private offer, as the module checked its signature: the
// fingerprint of its key, the label first seen with that key, whether the
// module's list has it, and the warnings (unlisted, label_changed,
// label_held_by_another_key).
export type MbsxProvider = {
  fingerprint: string;
  label: string;
  listed: boolean;
  warnings: string[];
};

// An offer to accept. A bridged offer's amounts are what its rate would mean for
// the request, not the network offer's own size.
export type SwapOffer = MbsxSwapFees & {
  id: string;
  kind: OfferKind;
  expire_at: string;
  accepted: boolean;
  state: 'RECEIVED' | 'REVOKED' | 'REJECTED';
  coin_send: string;
  coin_receive: string;
  amount_send: string;
  amount_receive: string;
  amount_receive_after_fees?: string;
  // Absent when the server had no price.
  market_amount_receive?: string;
  // Set when the offer gives less than the request's minimum, by shortfall in coin_receive.
  below_minimum?: boolean;
  shortfall?: string;
  // Lock time 1 in seconds; short_lock is set on a bridged offer under 12 hours.
  lock_time?: bigint;
  short_lock?: boolean;
  // Bridged only: the offerer's address.
  offerer_address?: string;
  // 0-100 from what the server has seen of the bridged offerer or the
  // provider, 50 for one it has not.
  offerer_reliability?: bigint;
  // Private only, a provider's offer; absent on the server's own.
  provider?: MbsxProvider;
};

export type SwapRequestDetails = SwapRequestSummary &
  MbsxSwapFees & {
    swapids?: string[];
    // Any swap under the request in a state the module counts as in progress.
    swaps_active?: boolean;
    offers?: SwapOffer[];
    error?: string;
  };

export type SwapEvent = {
  [key: string]: any;
};

export type SwapTxn = {
  type: string;
  txid: string;
  state?: string;
  confirms?: bigint;
  confirms_needed?: bigint;
};

export type SwapDetails = SwapSummary &
  MbsxSwapFees & {
    // Sats per kvB, not an amount in the coin's scale.
    fee_rate_from: bigint;
    fee_rate_to: bigint;
    // What that rate costs on each chain, estimated from the vsizes the module
    // knows before the transactions exist. Decimal strings, like the amounts.
    chain_fee_from?: string;
    chain_fee_to?: string;
    lock_type: string;
    // Seconds or blocks, per lock_type.
    lock_time_1: bigint;
    lock_time_2: bigint;
    expire_at: string;
    // This side's lock tx was sent and the swap has not settled.
    funds_at_risk?: boolean;
    // Its offer's provider, on a private swap from one.
    provider?: MbsxProvider;
    // Where the swap pays out, from the receive script the module keeps.
    address_to?: string;
    txns?: SwapTxn[];
    events?: SwapEvent[];
    error?: string;
  };

export type MbsxSettings = {
  bridge_pubkey: string;
  bridge_host: string;
  bridge_port: number;
};

// getInfo is declared as AnyMap in the spec, which cannot describe a record.
export type MbsxDepositScan = {
  state: 'scanning' | 'searching' | 'catching_up' | 'checking';
  rescan?: boolean;
  from_date?: string;
  from_height?: number;
  to_height?: number;
  next_index?: number;
  to_index?: number;
  highest_used?: number;
};

export type MbsxInfo = {
  connected: boolean;
  db_version?: number;
  identity_keyid?: string;
  // Only the coins config enabled; compiled_coins is every one the build has.
  coins: Record<
    string,
    {
      chain_height: number;
      bridge_supported: boolean;
      anchor_dispute?: {
        url: string;
        height: number;
        source: 'glue' | 'database';
      };
      deposit_scan?: MbsxDepositScan;
      deposit_scan_stopped_at?: number;
      scanned_height?: number;
      catch_up_height?: number;
      electrum_servers?: {
        url: string;
        state: 'active' | 'idle' | 'cooldown';
        live: boolean;
        error: string;
        version?: string;
      }[];
    }
  >;
  compiled_coins?: string[];
  max_margin_bps?: bigint;
  // Present while a restore's swaps are still being recovered.
  swap_recovery?: {count: number};
};

export type MbsxCoinPrices = {
  currency: string;
  updated_at: string;
  prices: Record<string, string>;
};
