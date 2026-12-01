import { Capacitor } from '@capacitor/core';

export type PlatformKind = 'electron' | 'android' | 'web';

export function getPlatform(): PlatformKind {
  if (typeof window !== 'undefined' && window.electronAPI) return 'electron';
  if (Capacitor.isNativePlatform()) return 'android';
  return 'web';
}

export const platform = {
  get kind(): PlatformKind {
    return getPlatform();
  },
  get isElectron(): boolean {
    return getPlatform() === 'electron';
  },
  get isAndroid(): boolean {
    return getPlatform() === 'android';
  },
  get isWeb(): boolean {
    return getPlatform() === 'web';
  },
  get supportsAudioOutputSelection(): boolean {
    if (typeof HTMLAudioElement === 'undefined') return false;
    return 'setSinkId' in HTMLAudioElement.prototype;
  },
};
