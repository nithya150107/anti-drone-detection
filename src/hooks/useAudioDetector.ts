import { useEffect, useSyncExternalStore } from 'react';
import { audioDetector } from '../services/audio/audioRuntime';
import type { AudioServiceState } from '../services/audio/audioDetectionService';

const subscribe = (cb: () => void): (() => void) => audioDetector.subscribe(() => cb());
const getSnapshot = (): AudioServiceState => audioDetector.getState();

/** Audio detector state + start/stop. The microphone is released when the component unmounts. */
export function useAudioDetector() {
  const state = useSyncExternalStore(subscribe, getSnapshot);
  useEffect(() => {
    return () => {
      void audioDetector.stop();
    };
  }, []);
  return {
    state,
    start: () => audioDetector.start(),
    stop: () => audioDetector.stop(),
  };
}
