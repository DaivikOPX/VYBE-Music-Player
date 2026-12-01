import { useSyncExternalStore } from 'react';

export interface ProgressState {
  currentTime: number;
  duration: number;
  updatedAt: number;
}

let snapshot: ProgressState = { currentTime: 0, duration: 0, updatedAt: Date.now() };
const listeners = new Set<() => void>();

export function publishProgress(currentTime: number, duration: number): void {
  if (snapshot.currentTime === currentTime && snapshot.duration === duration) return;
  snapshot = { currentTime, duration, updatedAt: Date.now() };
  for (const listener of listeners) {
    listener();
  }
}

export function getProgressSnapshot(): ProgressState {
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useProgress = (): ProgressState =>
  useSyncExternalStore(subscribe, getProgressSnapshot, getProgressSnapshot);

export function useQueueEstimate(
  fallbackTrackDuration: number,
  queue: ReadonlyArray<{ duration?: number }>,
  hasCurrentTrack: boolean
): { remainingSec: number; estimatedEndTime: Date | null } {
  const { currentTime, duration, updatedAt } = useProgress();
  const trackDur = duration > 0 ? duration : fallbackTrackDuration;
  const curRem = hasCurrentTrack && trackDur > 0 ? Math.max(0, trackDur - currentTime) : 0;
  const qRem = queue.reduce((acc, t) => acc + (t.duration || 0), 0);
  const remainingSec = Math.round(curRem + qRem);
  const estimatedEndTime = remainingSec > 0 ? new Date(updatedAt + remainingSec * 1000) : null;
  return { remainingSec, estimatedEndTime };
}
