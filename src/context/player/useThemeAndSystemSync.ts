import { useEffect } from 'react';
import { Track, Playlist, AudioSettings, ListeningStats } from '../../types';
import { PitchShifterController } from '../../utils/pitchShifter';
import {
  extractAccentPalette,
  buildVibrantPaletteFromHex,
  DEFAULT_ACCENT_PALETTE,
} from '../../utils/colorExtract';
import { getLocalDayKey } from './constants';

interface UseThemeAndSystemSyncDeps {
  settings: AudioSettings;
  currentTrack: Track | null;
  isPlaying: boolean;
  likedTrackIds: string[];
  decksRef: React.MutableRefObject<[HTMLAudioElement, HTMLAudioElement] | null>;
  pitchShifterRef: React.MutableRefObject<PitchShifterController | null>;
  setActiveAccentColor: React.Dispatch<React.SetStateAction<string>>;
  setListeningStats: React.Dispatch<React.SetStateAction<ListeningStats>>;
  setPlaylists: React.Dispatch<React.SetStateAction<Playlist[]>>;
}

export function useThemeAndSystemSync({
  settings,
  currentTrack,
  isPlaying,
  likedTrackIds,
  decksRef,
  pitchShifterRef,
  setActiveAccentColor,
  setListeningStats,
  setPlaylists,
}: UseThemeAndSystemSyncDeps) {
  useEffect(() => {
    window.electronAPI?.setCloseToTray?.(Boolean(settings.closeToTray));
  }, [settings.closeToTray]);

  useEffect(() => {
    window.electronAPI?.setStartOnBoot?.(Boolean(settings.startOnBoot));
  }, [settings.startOnBoot]);

  useEffect(() => {
    window.electronAPI?.setGlobalShortcuts?.(settings.globalShortcuts !== false);
  }, [settings.globalShortcuts]);

  useEffect(() => {
    document.documentElement.classList.remove('light-theme');
    document.documentElement.classList.toggle('hazy-theme', Boolean(settings.hazyMode));

    const zoom = settings.zoomLevel || 100;
    const factor = zoom / 100;
    const docStyle = document.documentElement.style as CSSStyleDeclaration & { zoom?: string };

    if (window.electronAPI?.setZoomFactor) {
      window.electronAPI.setZoomFactor(factor);
      docStyle.zoom = '';
      docStyle.width = '';
      docStyle.height = '';
      const root = document.getElementById('root');
      if (root) {
        const rootStyle = root.style as CSSStyleDeclaration & { zoom?: string };
        rootStyle.zoom = '';
        rootStyle.width = '';
        rootStyle.height = '';
      }
    } else if (factor === 1) {
      docStyle.zoom = '';
      docStyle.width = '';
      docStyle.height = '';
    } else {
      docStyle.zoom = `${factor}`;
      docStyle.width = `${(100 / factor).toFixed(3)}vw`;
      docStyle.height = `${(100 / factor).toFixed(3)}vh`;
    }

    if (settings.hazyMode) {
      const blurVal = typeof settings.hazyBlur === 'number' ? settings.hazyBlur : 45;
      const bgBlur = Math.round((blurVal / 100) * 80);
      const panelBlur = Math.round((blurVal / 100) * 44);
      const panelAlpha = (0.07 + (blurVal / 100) * 0.36).toFixed(3);
      const cardAlpha = (0.04 + (blurVal / 100) * 0.26).toFixed(3);

      docStyle.setProperty('--hazy-bg-blur', `${bgBlur}px`);
      docStyle.setProperty('--hazy-panel-blur', `${panelBlur}px`);
      docStyle.setProperty('--hazy-panel-bg', `rgba(12, 12, 18, ${panelAlpha})`);
      docStyle.setProperty('--hazy-card-bg', `rgba(255, 255, 255, ${cardAlpha})`);
    } else {
      docStyle.removeProperty('--hazy-bg-blur');
      docStyle.removeProperty('--hazy-panel-blur');
      docStyle.removeProperty('--hazy-panel-bg');
      docStyle.removeProperty('--hazy-card-bg');
    }
  }, [settings.hazyMode, settings.hazyBlur, settings.zoomLevel]);

  useEffect(() => {
    let cancelled = false;
    const rootStyle = document.documentElement.style;

    const resetAccent = () => {
      rootStyle.removeProperty('--color-spotify-green');
      rootStyle.removeProperty('--color-spotify-green-base');
      rootStyle.removeProperty('--color-spotify-green-hover');
      rootStyle.removeProperty('--color-spotify-green-press');
      rootStyle.removeProperty('--vybe-mood-accent');
      setActiveAccentColor(DEFAULT_ACCENT_PALETTE.accentHex);
    };

    if (settings.dynamicAccentColor === false || !currentTrack) {
      resetAccent();
      return;
    }

    const applyPalette = async () => {
      let palette = DEFAULT_ACCENT_PALETTE;
      if (currentTrack.coverUrl) {
        palette = await extractAccentPalette(currentTrack.coverUrl);
      } else if (currentTrack.accentColor && currentTrack.accentColor !== '#282828') {
        palette = buildVibrantPaletteFromHex(currentTrack.accentColor);
      }
      if (cancelled) return;

      if (
        palette.accentHex === DEFAULT_ACCENT_PALETTE.accentHex &&
        (!currentTrack.coverUrl || palette.moodHex === '#2a2a38')
      ) {
        resetAccent();
        return;
      }

      rootStyle.setProperty('--color-spotify-green', palette.accentHex);
      rootStyle.setProperty('--color-spotify-green-base', palette.accentHex);
      rootStyle.setProperty('--color-spotify-green-hover', palette.accentHoverHex);
      rootStyle.setProperty('--color-spotify-green-press', palette.moodHex);
      rootStyle.setProperty('--vybe-mood-accent', palette.moodHex);
      setActiveAccentColor(palette.accentHex);
    };

    void applyPalette();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.dynamicAccentColor,
    currentTrack?.id,
    currentTrack?.coverUrl,
    currentTrack?.accentColor,
    setActiveAccentColor,
  ]);

  useEffect(() => {
    if (!isPlaying || settings.privateSession) return;
    const id = window.setInterval(() => {
      const now = new Date();
      const nowMs = now.getTime();
      const dayKey = getLocalDayKey(now);
      const hour = now.getHours();
      setListeningStats(prev => {
        const curDay = prev.dailyListening[dayKey] || { sec: 0, plays: 0 };
        const hourlyMap = prev.hourlyListening || {};
        const curHour = hourlyMap[hour] || { sec: 0, plays: 0 };
        const isNewSession =
          !prev.lastSessionAt ||
          nowMs - prev.lastSessionAt > 20 * 60 * 1000 ||
          !prev.sessionCount;
        return {
          ...prev,
          totalListeningSec: prev.totalListeningSec + 1,
          dailyListening: {
            ...prev.dailyListening,
            [dayKey]: { ...curDay, sec: curDay.sec + 1 },
          },
          hourlyListening: {
            ...hourlyMap,
            [hour]: { ...curHour, sec: curHour.sec + 1 },
          },
          sessionCount: (prev.sessionCount || 0) + (isNewSession ? 1 : 0),
          totalSessionSec: (prev.totalSessionSec || 0) + 1,
          lastSessionAt: nowMs,
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPlaying, setListeningStats, settings.privateSession]);

  useEffect(() => {
    const linked = Boolean(settings.linkPitchTempo);
    if (decksRef.current) {
      for (const deck of decksRef.current) {
        deck.playbackRate = settings.playbackRate;
        deck.preservesPitch = !linked;
      }
    }
    pitchShifterRef.current?.setSemitones(linked ? 0 : settings.pitchSemitones ?? 0);
  }, [
    decksRef,
    pitchShifterRef,
    settings.playbackRate,
    settings.pitchSemitones,
    settings.linkPitchTempo,
  ]);

  useEffect(() => {
    setPlaylists(prev =>
      prev.map(p => (p.isLikedSongs ? { ...p, trackIds: Array.from(new Set(likedTrackIds)) } : p))
    );
  }, [likedTrackIds, setPlaylists]);

  useEffect(() => {
    window.electronAPI?.updatePlayState(
      isPlaying,
      currentTrack ? `${currentTrack.title} - ${currentTrack.artist}` : undefined
    );
  }, [isPlaying, currentTrack]);
}
