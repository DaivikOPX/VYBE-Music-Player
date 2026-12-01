import { useCallback, useEffect, useRef } from 'react';
import {
  Track,
  Playlist,
  PlaylistFolder,
  AudioSettings,
  UserProfile,
  PersistedAppState,
  ListeningStats,
  SmartRuleConfig,
  NativeAudioItem,
} from '../../types';
import {
  loadPersistedState,
  savePersistedState,
  loadBrowserAudioTracks,
  loadWebDirectoryHandles,
  collectFilesFromWebDirectoryHandle,
} from '../../utils/storage';
import { DEFAULT_SETTINGS, DEFAULT_PROFILE } from './constants';

interface UseAppPersistenceDeps {
  watchedFolders: string[];
  playlists: Playlist[];
  folders: PlaylistFolder[];
  likedTrackIds: string[];
  followedArtistIds: string[];
  savedAlbumIds: string[];
  playCounts: Record<string, number>;
  lastPlayedMap: Record<string, number>;
  recentlyPlayedIds: string[];
  queue: Track[];
  searchHistory: string[];
  listeningStats: ListeningStats;
  smartRules: SmartRuleConfig[];
  customTracksMeta: PersistedAppState['customTracksMeta'];
  volume: number;
  isMuted: boolean;
  isShuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';
  currentTrack: Track | null;
  settings: AudioSettings;
  profile: UserProfile;
  hasCompletedWelcome: boolean;
  tracks: Track[];
  isPlaying: boolean;
  currentTimeRef: React.MutableRefObject<number>;
  pendingSeekRef: React.MutableRefObject<number | null>;
  hydratedRef: React.MutableRefObject<boolean>;
  getActiveAudio: () => HTMLAudioElement | null;
  addLocalTracksToLibrary: (newTracks: Track[], silent?: boolean) => Promise<void>;
  mapNativeItemsToTracks: (items: NativeAudioItem[]) => Promise<Track[]>;
  importBrowserAudioFiles: (files: FileList | File[]) => void;
  setWatchedFolders: React.Dispatch<React.SetStateAction<string[]>>;
  setFolders: React.Dispatch<React.SetStateAction<PlaylistFolder[]>>;
  setLikedTrackIds: React.Dispatch<React.SetStateAction<string[]>>;
  setFollowedArtistIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSavedAlbumIds: React.Dispatch<React.SetStateAction<string[]>>;
  setPlayCounts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setLastPlayedMap: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setRecentlyPlayedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSearchHistory: React.Dispatch<React.SetStateAction<string[]>>;
  setListeningStats: React.Dispatch<React.SetStateAction<ListeningStats>>;
  setSmartRules: React.Dispatch<React.SetStateAction<SmartRuleConfig[]>>;
  setCustomTracksMeta: React.Dispatch<React.SetStateAction<PersistedAppState['customTracksMeta']>>;
  setVolumeState: React.Dispatch<React.SetStateAction<number>>;
  setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;
  setIsShuffle: React.Dispatch<React.SetStateAction<boolean>>;
  setRepeatMode: React.Dispatch<React.SetStateAction<'off' | 'all' | 'one'>>;
  setSettings: React.Dispatch<React.SetStateAction<AudioSettings>>;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  setPlaylists: React.Dispatch<React.SetStateAction<Playlist[]>>;
  setQueue: React.Dispatch<React.SetStateAction<Track[]>>;
  setCurrentTrack: React.Dispatch<React.SetStateAction<Track | null>>;
  setContextTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  setDuration: (d: number) => void;
  setCurrentTime: (t: number) => void;
  setHasCompletedWelcome: React.Dispatch<React.SetStateAction<boolean>>;
  setIsWelcomeOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useAppPersistence(deps: UseAppPersistenceDeps) {
  const {
    watchedFolders,
    playlists,
    folders,
    likedTrackIds,
    followedArtistIds,
    savedAlbumIds,
    playCounts,
    lastPlayedMap,
    recentlyPlayedIds,
    queue,
    searchHistory,
    listeningStats,
    smartRules,
    customTracksMeta,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    currentTrack,
    settings,
    profile,
    hasCompletedWelcome,
    tracks,
    isPlaying,
    currentTimeRef,
    pendingSeekRef,
    hydratedRef,
    getActiveAudio,
    addLocalTracksToLibrary,
    mapNativeItemsToTracks,
    importBrowserAudioFiles,
    setWatchedFolders,
    setFolders,
    setLikedTrackIds,
    setFollowedArtistIds,
    setSavedAlbumIds,
    setPlayCounts,
    setLastPlayedMap,
    setRecentlyPlayedIds,
    setSearchHistory,
    setListeningStats,
    setSmartRules,
    setCustomTracksMeta,
    setVolumeState,
    setIsMuted,
    setIsShuffle,
    setRepeatMode,
    setSettings,
    setProfile,
    setPlaylists,
    setQueue,
    setCurrentTrack,
    setContextTracks,
    setDuration,
    setCurrentTime,
    setHasCompletedWelcome,
    setIsWelcomeOpen,
  } = deps;

  const buildPersistedState = useCallback(
    (): PersistedAppState => ({
      version: 1,
      watchedFolders,
      playlists,
      folders,
      likedTrackIds,
      followedArtistIds,
      savedAlbumIds,
      playCounts,
      lastPlayedMap,
      recentlyPlayedIds,
      queueTrackIds: queue.map(q => q.id),
      searchHistory,
      listeningStats,
      smartRules,
      customTracksMeta,
      volume,
      isMuted,
      isShuffle,
      repeatMode,
      lastTrackId: currentTrack?.id || null,
      lastPositionSec: currentTimeRef.current,
      settings,
      profile,
      hasCompletedWelcome,
      cachedTracks: window.electronAPI
        ? tracks.filter(t => t.audioUrl && !t.audioUrl.startsWith('blob:'))
        : undefined,
    }),
    [
      watchedFolders,
      playlists,
      folders,
      likedTrackIds,
      followedArtistIds,
      savedAlbumIds,
      playCounts,
      lastPlayedMap,
      recentlyPlayedIds,
      queue,
      searchHistory,
      listeningStats,
      smartRules,
      customTracksMeta,
      volume,
      isMuted,
      isShuffle,
      repeatMode,
      currentTrack?.id,
      currentTimeRef,
      settings,
      profile,
      hasCompletedWelcome,
      tracks,
    ]
  );

  const buildPersistedStateRef = useRef(buildPersistedState);
  buildPersistedStateRef.current = buildPersistedState;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadPersistedState();
      if (cancelled) return;

      const applyRestoredTrackAndQueue = (
        availableTracks: Track[],
        savedState: PersistedAppState,
        mergedSettings: AudioSettings
      ) => {
        if (savedState.queueTrackIds?.length && availableTracks.length > 0) {
          const restoredQueue = savedState.queueTrackIds
            .map(id => availableTracks.find(t => t.id === id))
            .filter((t): t is Track => Boolean(t));
          if (restoredQueue.length > 0) setQueue(restoredQueue);
        }

        if (
          savedState.lastTrackId &&
          mergedSettings.resumeOnStartup !== false &&
          availableTracks.length > 0
        ) {
          const found = availableTracks.find(t => t.id === savedState.lastTrackId);
          if (found) {
            setCurrentTrack(found);
            setContextTracks(availableTracks);
            setDuration(found.duration || 0);
            setCurrentTime(savedState.lastPositionSec || 0);
            const audio = getActiveAudio();
            if (audio) {
              if (
                found.audioUrl.startsWith('http://') ||
                found.audioUrl.startsWith('https://') ||
                found.audioUrl.startsWith('local-audio://')
              ) {
                audio.crossOrigin = 'anonymous';
              } else {
                audio.removeAttribute('crossorigin');
              }
              audio.src = found.audioUrl;
              audio.volume = savedState.isMuted ? 0 : savedState.volume ?? 0.8;
              pendingSeekRef.current = savedState.lastPositionSec || 0;
            }
          }
        }
      };

      let initialTracks: Track[] = [];
      let mergedSettings = DEFAULT_SETTINGS;

      if (saved) {
        if (saved.watchedFolders?.length) setWatchedFolders(saved.watchedFolders);
        if (saved.folders?.length) setFolders(saved.folders);
        setLikedTrackIds(saved.likedTrackIds || []);
        setFollowedArtistIds(saved.followedArtistIds || []);
        if (saved.savedAlbumIds) setSavedAlbumIds(saved.savedAlbumIds);
        setPlayCounts(saved.playCounts || {});
        if (saved.lastPlayedMap) setLastPlayedMap(saved.lastPlayedMap);
        setRecentlyPlayedIds(saved.recentlyPlayedIds || []);
        if (saved.searchHistory) setSearchHistory(saved.searchHistory);
        if (saved.listeningStats) setListeningStats(saved.listeningStats);
        if (saved.smartRules) setSmartRules(saved.smartRules);
        if (saved.customTracksMeta) setCustomTracksMeta(saved.customTracksMeta);

        setVolumeState(saved.volume ?? 0.8);
        setIsMuted(Boolean(saved.isMuted));
        setIsShuffle(Boolean(saved.isShuffle));
        setRepeatMode(saved.repeatMode || 'off');
        mergedSettings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
        setSettings(mergedSettings);
        if (saved.profile) setProfile({ ...DEFAULT_PROFILE, ...saved.profile });

        if (window.electronAPI && saved.cachedTracks?.length) {
          const metaMap = saved.customTracksMeta || {};
          initialTracks = saved.cachedTracks.map(t => (metaMap[t.id] ? { ...t, ...metaMap[t.id] } : t));
          await addLocalTracksToLibrary(initialTracks, true);
        }

        if (saved.playlists?.length) {
          setPlaylists(prev => {
            const localPl = prev.find(p => p.isLocalFiles);
            const merged = [...saved.playlists];
            if (localPl && !merged.some(p => p.isLocalFiles)) {
              merged.splice(1, 0, localPl);
            } else if (localPl) {
              const idx = merged.findIndex(p => p.isLocalFiles);
              merged[idx] = {
                ...merged[idx],
                trackIds: Array.from(new Set([...merged[idx].trackIds, ...localPl.trackIds])),
              };
            }
            return merged;
          });
        }

        if (initialTracks.length > 0) {
          applyRestoredTrackAndQueue(initialTracks, saved, mergedSettings);
        }
      }

      const isDevEnv =
        Boolean(window.electronAPI?.isDev) ||
        (typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));

      const seenWelcome =
        !isDevEnv &&
        (Boolean(saved?.hasCompletedWelcome) ||
          (() => {
            try {
              return localStorage.getItem('vybe_welcome_completed_v1') === 'true';
            } catch {
              return false;
            }
          })());
      setHasCompletedWelcome(seenWelcome);
      if (!seenWelcome || isDevEnv) {
        setIsWelcomeOpen(true);
      }

      hydratedRef.current = true;

      let restoredTracks: Track[] = [];
      if (window.electronAPI && saved?.watchedFolders?.length) {
        const items = await window.electronAPI.scanWatchedFolders(saved.watchedFolders);
        if (!cancelled && items.length > 0) {
          restoredTracks = await mapNativeItemsToTracks(items);
        }
      } else if (!window.electronAPI) {
        restoredTracks = await loadBrowserAudioTracks();
        const handles = await loadWebDirectoryHandles();
        if (handles.length > 0 && !cancelled) {
          setWatchedFolders(handles.map(h => h.key));
          for (const entry of handles) {
            try {
              const perm = await (
                entry.handle as unknown as {
                  queryPermission?: (opts: { mode: string }) => Promise<string>;
                }
              ).queryPermission?.({ mode: 'read' });
              if (perm === 'granted') {
                const dirFiles = await collectFilesFromWebDirectoryHandle(entry.handle);
                if (dirFiles.length > 0 && !cancelled) {
                  window.setTimeout(() => importBrowserAudioFiles(dirFiles), 150);
                }
              }
            } catch {
              // ignore handle permission errors
            }
          }
        }
      }

      if (cancelled) return;

      if (restoredTracks.length > 0) {
        const metaMap = saved?.customTracksMeta || {};
        restoredTracks = restoredTracks.map(t => (metaMap[t.id] ? { ...t, ...metaMap[t.id] } : t));
        await addLocalTracksToLibrary(restoredTracks, true);

        if (saved && initialTracks.length === 0) {
          applyRestoredTrackAndQueue(restoredTracks, saved, mergedSettings);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addLocalTracksToLibrary, mapNativeItemsToTracks, getActiveAudio]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const t = window.setTimeout(() => {
      void savePersistedState(buildPersistedStateRef.current());
    }, 150);
    return () => window.clearTimeout(t);
  }, [buildPersistedState, hydratedRef]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    if (!isPlaying) {
      void savePersistedState(buildPersistedStateRef.current());
      return;
    }
    const id = window.setInterval(() => {
      void savePersistedState(buildPersistedStateRef.current());
    }, 3000);
    return () => window.clearInterval(id);
  }, [isPlaying, hydratedRef]);

  useEffect(() => {
    const flushState = () => {
      if (!hydratedRef.current) return;
      void savePersistedState(buildPersistedStateRef.current());
    };
    window.addEventListener('beforeunload', flushState);
    window.addEventListener('pagehide', flushState);
    return () => {
      window.removeEventListener('beforeunload', flushState);
      window.removeEventListener('pagehide', flushState);
    };
  }, [hydratedRef]);
}
