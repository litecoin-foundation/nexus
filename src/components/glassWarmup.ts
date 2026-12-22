import {AppState} from 'react-native';

// These globals are installed by React Native's timer setup.
declare function requestIdleCallback(callback: () => void): number;
declare function cancelIdleCallback(id: number): void;

export const scheduleGlassWarmup = (phase: 'splash' | 'unlock') => {
  let resume: ReturnType<typeof AppState.addEventListener> | undefined;
  const run = () => {
    // Biometric prompts can temporarily suspend GPU work during launch.
    if (
      AppState.currentState === 'inactive' ||
      AppState.currentState === 'background'
    ) {
      resume = AppState.addEventListener('change', state => {
        if (state !== 'active') return;
        resume?.remove();
        resume = undefined;
        idle = requestIdleCallback(run);
      });
      return;
    }
    try {
      // Even loading the effects can compile SkSL. Keep that work out of
      // the app's initial render and off the path to hiding the splash.
      const {warmGlass} =
        require('./glassWarmupScenes') as typeof import('./glassWarmupScenes');
      warmGlass(phase);
    } catch (error) {
      if (__DEV__) console.warn('Glass warmup unavailable', error);
    }
  };
  let idle = requestIdleCallback(run);
  return () => {
    resume?.remove();
    cancelIdleCallback(idle);
  };
};
