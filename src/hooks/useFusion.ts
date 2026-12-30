import { useSyncExternalStore } from 'react';
import { fusionController, type FusionSnapshot } from '../services/fusion/fusionController';

/** Live fusion snapshot (camera state, audio state, fused decision, alert status, recent events). */
export function useFusion(): FusionSnapshot {
  return useSyncExternalStore(fusionController.subscribe, fusionController.getSnapshot);
}
