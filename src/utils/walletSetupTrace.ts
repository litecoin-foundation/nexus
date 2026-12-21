import {useSyncExternalStore} from 'react';

// Wallet creation steps, shown under the onboarding spinner when it stalls.
// In memory only: a relaunch starts a fresh attempt.
export interface WalletSetupStep {
  at: number;
  step: string;
  error?: string;
}

const MAX_STEPS = 40;

let startedAt = Date.now();
let steps: readonly WalletSetupStep[] = [];
const listeners = new Set<() => void>();

const record = (entry: Omit<WalletSetupStep, 'at'>) => {
  steps = [...steps, {at: Date.now() - startedAt, ...entry}].slice(-MAX_STEPS);
  listeners.forEach(listener => listener());
};

const describe = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export const resetWalletSetupTrace = () => {
  startedAt = Date.now();
  steps = [];
  listeners.forEach(listener => listener());
};

export const walletSetupStartedAt = () => startedAt;

export const traceWalletSetup = (step: string) => record({step});

export const traceWalletSetupFailure = (step: string, error: unknown) =>
  record({step, error: describe(error)});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => steps;

export const useWalletSetupTrace = () => useSyncExternalStore(subscribe, snapshot);
