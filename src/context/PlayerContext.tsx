import React, { createContext, useContext, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { publishProgress } from './ProgressContext';
import {
  Track,
  Playlist,
  Artist,
  AlbumSummary,
  ViewRoute,
  RightDrawerMode,
  AudioSettings,
  UserProfile,
  PersistedAppState,
  PlaylistFolder,
  ListeningStats,
  SmartRuleConfig,
} from '../types';
import { INITIAL_PLAYLISTS } from '../data/mockData';
import {
  EQ_BANDS,
  EQ_PRESETS,
  DEFAULT_SETTINGS,
  DEFAULT_PROFILE,
  LocalMedia,
  AbLoopState,
  SleepTimerMode,
  PlayerContextType,
  getLocalDayKey,
  deriveArtists,
  deriveAlbums,
} from './player/constants';
import { useAudioGraph } from './player/useAudioGraph';
import { useLibraryImports } from './player/useLibraryImports';
import { useOnlineEnrichment } from './player/useOnlineEnrichment';
import { useQueueAndLibraryActions } from './player/useQueueAndLibraryActions';
import { useAppPersistence } from './player/useAppPersistence';
import { usePlaybackSettings } from './player/usePlaybackSettings';
import { useThemeAndSystemSync } from './player/useThemeAndSystemSync';
import { usePlaybackEngine } from './player/usePlaybackEngine';

export { EQ_BANDS, EQ_PRESETS };
export type { AbLoopState, SleepTimerMode };

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

export const PlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>(INITIAL_PLAYLISTS);
  const [folders, setFolders] = useState<PlaylistFolder[]>([]);
  const [watchedFolders, setWatchedFolders] = useState<string[]>([]);
  const [likedTrackIds, setLikedTrackIds] = useState<string[]>([]);
  const [followedArtistIds, setFollowedArtistIds] = useState<string[]>([]);
  const [savedPlaylistIds, setSavedPlaylistIds] = useState<string[]>(['liked-songs']);
  const [savedAlbumIds, setSavedAlbumIds] = useState<string[]>([]);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>({});
  const [lastPlayedMap, setLastPlayedMap] = useState<Record<string, number>>({});
  const [recentlyPlayedIds, setRecentlyPlayedIds] = useState<string[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [listeningStats, setListeningStats] = useState<ListeningStats>({
    totalListeningSec: 0,
    dailyListening: {},
    hourlyListening: {},
    skipCounts: {},
    totalSkips: 0,
    sessionCount: 0,
    totalSessionSec: 0,
    lastSessionAt: 0
  });
  const [smartRules, setSmartRules] = useState<SmartRuleConfig[]>([]);
  const [customTracksMeta, setCustomTracksMeta] = useState<PersistedAppState['customTracksMeta']>({});
  const [missingTrackIds, setMissingTrackIds] = useState<string[]>([]);
  const [disconnectedDriveTrackIds, setDisconnectedDriveTrackIds] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [designingCoverPlaylistId, setDesigningCoverPlaylistId] = useState<string | null>(null);

  const openCoverDesigner = useCallback((playlistId: string) => {
    setDesigningCoverPlaylistId(playlistId);
  }, []);

  const closeCoverDesigner = useCallback(() => {
    setDesigningCoverPlaylistId(null);
  }, []);

  // Playback state
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [contextTracks, setContextTracks] = useState<Track[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const setCurrentTime = useCallback((t: number) => {
    currentTimeRef.current = t;
    publishProgress(t, durationRef.current);
  }, []);
  const setDuration = useCallback((d: number) => {
    durationRef.current = d;
    publishProgress(currentTimeRef.current, d);
  }, []);
  const [volume, setVolumeState] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('off');

  const [settings, setSettings] = useState<AudioSettings>(DEFAULT_SETTINGS);
  const [activeAccentColor, setActiveAccentColor] = useState('#1ed760');
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [abLoop, setAbLoop] = useState<AbLoopState>({ a: null, b: null });
  const [sleepTimer, setSleepTimer] = useState<SleepTimerMode>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // Dual audio decks for seamless crossfading + gapless preloading + Web Audio EQ
  const decksRef = useRef<[HTMLAudioElement, HTMLAudioElement] | null>(null);
  const activeDeckIdxRef = useRef<0 | 1>(0);
  const crossfadeActiveRef = useRef(false);
  const preloadedNextRef = useRef<{
    forTrackId: string;
    targetTrack: Track;
    fromQueue: boolean;
    deckIdx: 0 | 1;
  } | null>(null);

  const tracksRef = useRef<Track[]>([]);
  const playlistsRef = useRef<Playlist[]>(INITIAL_PLAYLISTS);
  const currentTrackRef = useRef<Track | null>(null);
  const contextTracksRef = useRef<Track[]>([]);
  const queueRef = useRef<Track[]>([]);
  const repeatModeRef = useRef<'off' | 'all' | 'one'>('off');
  const isShuffleRef = useRef(false);
  const volumeRef = useRef(0.8);
  const isMutedRef = useRef(false);
  const settingsRef = useRef<AudioSettings>(DEFAULT_SETTINGS);
  const abLoopRef = useRef<AbLoopState>({ a: null, b: null });
  const sleepTimerRef = useRef<SleepTimerMode>(null);
  const isScrubbingRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const playSessionRef = useRef(0);
  const hydratedRef = useRef(false);

  tracksRef.current = tracks;
  playlistsRef.current = playlists;
  currentTrackRef.current = currentTrack;
  contextTracksRef.current = contextTracks;
  queueRef.current = queue;
  repeatModeRef.current = repeatMode;
  isShuffleRef.current = isShuffle;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  settingsRef.current = settings;
  abLoopRef.current = abLoop;
  sleepTimerRef.current = sleepTimer;

  // Navigation history (atomic state)
  const [navState, setNavState] = useState<{ history: ViewRoute[]; index: number }>({
    history: [{ name: 'home' }],
    index: 0
  });
  const route = navState.history[navState.index];

  const [searchQuery, setSearchQueryState] = useState('');
  const [isRightDrawerOpen, setIsRightDrawerOpen] = useState(false);
  const [rightDrawerMode, setRightDrawerMode] = useState<RightDrawerMode>('nowPlaying');
  const [activeDeviceId, setActiveDeviceId] = useState('default');
  const [audioOutputDevices, setAudioOutputDevices] = useState<{ deviceId: string; label: string }[]>([]);
  const [isMiniplayer, setIsMiniplayer] = useState(false);
  const [isTheaterMode, setIsTheaterMode] = useState(false);
  const [isMobilePlayerOpen, setIsMobilePlayerOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);
  const [hasCompletedWelcome, setHasCompletedWelcome] = useState(false);
  const openWelcomeTour = useCallback(() => setIsWelcomeOpen(true), []);
  const completeWelcomeTour = useCallback(() => {
    setHasCompletedWelcome(true);
    setIsWelcomeOpen(false);
    try {
      localStorage.setItem('vybe_welcome_completed_v1', 'true');
    } catch {
      // ignore
    }
  }, []);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  const artists = useMemo<Artist[]>(() => deriveArtists(tracks), [tracks]);
  const albums = useMemo<AlbumSummary[]>(() => deriveAlbums(tracks, savedAlbumIds), [tracks, savedAlbumIds]);

  const {
    audioCtxRef,
    deckGainNodesRef,
    pitchShifterRef,
    getActiveAudio,
    ensureAudioGraph,
    getFrequencyData,
    getWaveformData,
  } = useAudioGraph(decksRef, activeDeckIdxRef, settings, settingsRef);

  const {
    fileInputRef,
    folderInputRef,
    mapNativeItemsToTracks,
    addLocalTracksToLibrary,
    importBrowserAudioFiles,
    pickNativeAudioFiles,
    pickNativeAudioFolder,
    rescanWatchedFolders,
    handleDroppedFiles,
    checkMissingFiles,
    removeMissingTracks,
    updateTrackMetadata,
    toggleTrackExplicit,
    renameTrackFile,
  } = useLibraryImports({
    tracks,
    tracksRef,
    currentTrackRef,
    watchedFolders,
    missingTrackIds,
    setTracks,
    setPlaylists,
    setSavedPlaylistIds,
    setWatchedFolders,
    setMissingTrackIds,
    setDisconnectedDriveTrackIds,
    setCustomTracksMeta,
    setCurrentTrack,
    setIsImporting,
    showToast,
  });

  const {
    isFetchingLyrics,
    lyricsStatusText,
    isFetchingCovers,
    updateTrackLyrics,
    fetchLyricsForTrack,
    fetchCoverForTrack,
    fetchMissingCoversBatch,
  } = useOnlineEnrichment({
    tracks,
    tracksRef,
    currentTrack,
    currentTrackRef,
    settings,
    settingsRef,
    setTracks,
    setCurrentTrack,
    setCustomTracksMeta,
    updateTrackMetadata,
    showToast,
  });

  useThemeAndSystemSync({
    settings,
    currentTrack,
    isPlaying,
    likedTrackIds,
    decksRef,
    pitchShifterRef,
    setActiveAccentColor,
    setListeningStats,
    setPlaylists,
  });

  useAppPersistence({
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
  });

  const navigate = useCallback((nextRoute: ViewRoute) => {
    setNavState(prev => {
      const cur = prev.history[prev.index];
      if (JSON.stringify(cur) === JSON.stringify(nextRoute)) return prev;
      const sliced = prev.history.slice(0, prev.index + 1);
      const updated = [...sliced, nextRoute];
      return { history: updated, index: updated.length - 1 };
    });
  }, []);

  const goBack = useCallback(() => {
    setNavState(prev => ({ ...prev, index: Math.max(0, prev.index - 1) }));
  }, []);

  const goForward = useCallback(() => {
    setNavState(prev => ({ ...prev, index: Math.min(prev.history.length - 1, prev.index + 1) }));
  }, []);

  const {
    playNextInQueue,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    moveQueueItem,
    shuffleQueue,
    reverseQueue,
    saveQueueAsPlaylist,
    toggleLikeTrack,
    toggleFollowArtist,
    toggleSavePlaylist,
    togglePinPlaylist,
    createFolder,
    renameFolder,
    deleteFolder,
    movePlaylistToFolder,
    createPlaylist,
    importM3uPlaylist,
    deletePlaylist,
    renamePlaylist,
    updatePlaylistCover,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    removeTrackFromLibrary,
  } = useQueueAndLibraryActions({
    tracksRef,
    playlistsRef,
    currentTrackRef,
    queueRef,
    preloadedNextRef,
    decksRef,
    folders,
    profileDisplayName: profile.displayName,
    setQueue,
    setPlaylists,
    setFolders,
    setLikedTrackIds,
    setFollowedArtistIds,
    setSavedPlaylistIds,
    setTracks,
    setContextTracks,
    setRecentlyPlayedIds,
    setPlayCounts,
    setCurrentTrack,
    setIsPlaying,
    setAbLoop,
    setCurrentTime,
    setDuration,
    navigate,
    showToast,
  });

  const setSearchQuery = useCallback((q: string) => {
    setSearchQueryState(q);
    if (q.trim().length > 0 && route.name !== 'search') {
      navigate({ name: 'search' });
    }
  }, [route.name, navigate]);

  const recordTrackPlay = useCallback((trackId: string) => {
    if (settingsRef.current.privateSession) return;
    const now = new Date();
    const nowMs = now.getTime();
    const dayKey = getLocalDayKey(now);
    const hour = now.getHours();
    setPlayCounts(prev => ({ ...prev, [trackId]: (prev[trackId] || 0) + 1 }));
    setLastPlayedMap(prev => ({ ...prev, [trackId]: nowMs }));
    setRecentlyPlayedIds(prev => [trackId, ...prev.filter(id => id !== trackId)].slice(0, 40));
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
        dailyListening: {
          ...prev.dailyListening,
          [dayKey]: { ...curDay, plays: curDay.plays + 1 }
        },
        hourlyListening: {
          ...hourlyMap,
          [hour]: { ...curHour, plays: curHour.plays + 1 }
        },
        sessionCount: (prev.sessionCount || 0) + (isNewSession ? 1 : 0),
        lastSessionAt: nowMs
      };
    });
  }, []);

  const {
    playTrack,
    nextTrack,
    prevTrack,
    togglePlay,
    seek,
    beginScrub,
    commitScrub,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
  } = usePlaybackEngine({
    decksRef,
    activeDeckIdxRef,
    audioCtxRef,
    deckGainNodesRef,
    pitchShifterRef,
    crossfadeActiveRef,
    preloadedNextRef,
    tracksRef,
    currentTrackRef,
    contextTracksRef,
    queueRef,
    repeatModeRef,
    isShuffleRef,
    volumeRef,
    isMutedRef,
    settingsRef,
    abLoopRef,
    sleepTimer,
    sleepTimerRef,
    isScrubbingRef,
    pendingSeekRef,
    playSessionRef,
    durationRef,
    getActiveAudio,
    ensureAudioGraph,
    recordTrackPlay,
    setTracks,
    setQueue,
    setCurrentTrack,
    setContextTracks,
    setActivePlaylistId,
    setIsPlaying,
    setAbLoop,
    setSleepTimer,
    setSleepRemainingSec,
    setListeningStats,
    setVolumeState,
    setIsMuted,
    setIsShuffle,
    setRepeatMode,
    setCurrentTime,
    setDuration,
    showToast,
  });

  const {
    setEqPreset,
    setEqBandGain,
    saveCustomEqPreset,
    deleteCustomEqPreset,
    setCrossfadeSec,
    setPlaybackRate,
    setPitchSemitones,
    setLinkPitchTempo,
    resetTempoAndPitch,
    updateAudioSettings,
    importLibraryBackup,
    updateProfile,
    removeWatchedFolder,
    clearListeningHistory,
    addSearchHistory,
    clearSearchHistory,
    toggleSaveAlbum,
    addCustomSmartRule,
    deleteCustomSmartRule,
    exportLibraryBackup,
    setCompactMode,
    setAmoledMode,
    setHazyMode,
    setHazyBlur,
    setLoopA,
    setLoopB,
    clearAbLoop,
    startSleepTimer,
    selectAudioOutputDevice,
  } = usePlaybackSettings({
    settings,
    settingsRef,
    profile,
    watchedFolders,
    playlists,
    folders,
    smartRules,
    likedTrackIds,
    followedArtistIds,
    savedAlbumIds,
    playCounts,
    lastPlayedMap,
    listeningStats,
    searchHistory,
    recentlyPlayedIds,
    currentTrackRef,
    currentTimeRef,
    decksRef,
    audioCtxRef,
    getActiveAudio,
    setSettings,
    setProfile,
    setLikedTrackIds,
    setFollowedArtistIds,
    setPlayCounts,
    setLastPlayedMap,
    setRecentlyPlayedIds,
    setSavedAlbumIds,
    setFolders,
    setSmartRules,
    setSearchHistory,
    setListeningStats,
    setPlaylists,
    setWatchedFolders,
    setAbLoop,
    setSleepTimer,
    setSleepRemainingSec,
    setActiveDeviceId,
    setAudioOutputDevices,
    showToast,
  });

  // OS MediaSession + Desktop Taskbar/Tray + Android Foreground Media Service
  useEffect(() => {
    const cur = currentTrack;
    if ('mediaSession' in navigator) {
      if (cur) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: cur.title,
          artist: cur.artist,
          album: cur.album,
          artwork: cur.coverUrl ? [{ src: cur.coverUrl, sizes: '512x512', type: 'image/jpeg' }] : []
        });
      } else {
        navigator.mediaSession.metadata = null;
      }
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : cur ? 'paused' : 'none';
      const dur = durationRef.current;
      if (cur && Number.isFinite(dur) && dur > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: settings.playbackRate,
            position: Math.min(dur, Math.max(0, currentTimeRef.current))
          });
        } catch {
          // ignore unsupported setPositionState
        }
      }
      try {
        navigator.mediaSession.setActionHandler('play', () => {
          if (!decksRef.current?.[activeDeckIdxRef.current]?.paused) return;
          togglePlay();
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          if (decksRef.current?.[activeDeckIdxRef.current]?.paused) return;
          togglePlay();
        });
        navigator.mediaSession.setActionHandler('previoustrack', () => prevTrack());
        navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
        navigator.mediaSession.setActionHandler('seekto', details => {
          if (typeof details.seekTime === 'number') seek(details.seekTime);
        });
        navigator.mediaSession.setActionHandler('seekbackward', details => {
          const offset = details.seekOffset || 10;
          const deck = decksRef.current?.[activeDeckIdxRef.current];
          if (deck) seek(Math.max(0, deck.currentTime - offset));
        });
        navigator.mediaSession.setActionHandler('seekforward', details => {
          const offset = details.seekOffset || 10;
          const deck = decksRef.current?.[activeDeckIdxRef.current];
          if (deck) seek(Math.min(durationRef.current || 0, deck.currentTime + offset));
        });
      } catch {
        // ignore unsupported mediaSession actions
      }
    }
  }, [currentTrack, isPlaying, settings.playbackRate, togglePlay, prevTrack, nextTrack, seek]);

  // Sync Android native Foreground Media Service when track or play/pause changes
  useEffect(() => {
    if (!LocalMedia) return;
    if (!currentTrack) {
      void LocalMedia.stopService().catch(() => {});
      return;
    }
    void LocalMedia.updateState({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      isPlaying,
      durationMs: Math.round((durationRef.current || currentTrack.duration || 0) * 1000),
      positionMs: Math.round((getActiveAudio()?.currentTime || 0) * 1000),
      coverDataUrl: currentTrack.coverUrl?.startsWith('data:image') ? currentTrack.coverUrl : ''
    }).catch(() => {});
  }, [currentTrack, isPlaying, getActiveAudio]);

  // Listen to native media control events from Desktop Tray/Thumbar and Android Notification/Lockscreen
  useEffect(() => {
    const dispatchControl = (action: string) => {
      if (action === 'toggle') {
        togglePlay();
      } else if (action === 'play') {
        if (decksRef.current?.[activeDeckIdxRef.current]?.paused) togglePlay();
      } else if (action === 'pause') {
        if (decksRef.current && !decksRef.current[activeDeckIdxRef.current]?.paused) togglePlay();
      } else if (action === 'next') {
        nextTrack();
      } else if (action === 'prev') {
        prevTrack();
      }
    };

    const unsubElectron = window.electronAPI?.onMediaControl?.(dispatchControl);
    const unsubOpenFiles = window.electronAPI?.onOpenFiles?.(async (items) => {
      if (!items || items.length === 0) return;
      const mapped = await mapNativeItemsToTracks(items);
      await addLocalTracksToLibrary(mapped);
      if (mapped[0]) {
        playTrack(mapped[0], mapped, null);
      }
    });
    let capHandle: { remove: () => Promise<void> } | null = null;
    if (LocalMedia) {
      void LocalMedia.addListener('mediaControl', ({ action }) => {
        dispatchControl(action);
      }).then(h => {
        capHandle = h;
      });
    }
    return () => {
      unsubElectron?.();
      unsubOpenFiles?.();
      void capHandle?.remove();
    };
  }, [togglePlay, nextTrack, prevTrack, mapNativeItemsToTracks, addLocalTracksToLibrary, playTrack]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate({ name: 'search' });
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '/') {
        e.preventDefault();
        navigate({ name: 'search' });
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      } else if (e.key === '?' || ((e.ctrlKey || e.metaKey) && e.key === '/')) {
        e.preventDefault();
        setIsShortcutsOpen(p => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        nextTrack();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        prevTrack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, toggleMute, nextTrack, prevTrack, navigate]);

  const playPlaylist = useCallback((playlistId: string, startIndex = 0) => {
    const pl = playlistsRef.current.find(p => p.id === playlistId);
    if (!pl) return;
    const plTracks = pl.trackIds
      .map(id => tracksRef.current.find(t => t.id === id))
      .filter((t): t is Track => Boolean(t));
    if (plTracks.length === 0) {
      showToast(`"${pl.title}" has no tracks yet`);
      return;
    }
    const target = plTracks[Math.min(startIndex, plTracks.length - 1)];
    if (currentTrackRef.current?.id === target.id && activePlaylistId === playlistId && startIndex === 0) {
      togglePlay();
    } else {
      playTrack(target, plTracks, playlistId);
    }
  }, [activePlaylistId, togglePlay, playTrack, showToast]);


  const openRightDrawer = useCallback((mode: RightDrawerMode) => {
    setRightDrawerMode(mode);
    setIsRightDrawerOpen(true);
  }, []);

  const toggleRightDrawer = useCallback((mode: RightDrawerMode) => {
    if (isRightDrawerOpen && rightDrawerMode === mode) {
      setIsRightDrawerOpen(false);
    } else {
      setRightDrawerMode(mode);
      setIsRightDrawerOpen(true);
    }
  }, [isRightDrawerOpen, rightDrawerMode]);

  const closeRightDrawer = useCallback(() => setIsRightDrawerOpen(false), []);

  return (
    <PlayerContext.Provider
      value={{
        tracks,
        playlists,
        folders,
        artists,
        albums,
        watchedFolders,
        likedTrackIds,
        followedArtistIds,
        savedPlaylistIds,
        savedAlbumIds,
        playCounts,
        lastPlayedMap,
        recentlyPlayedIds,
        searchHistory,
        listeningStats,
        smartRules,
        missingTrackIds,
        disconnectedDriveTrackIds,
        isImporting,
        currentTrack,
        activePlaylistId,
        contextTracks,
        queue,
        isPlaying,
        volume,
        isMuted,
        isShuffle,
        repeatMode,
        settings,
        activeAccentColor,
        isFetchingLyrics,
        lyricsStatusText,
        fetchLyricsForTrack,
        updateAudioSettings,
        profile,
        updateProfile,
        removeWatchedFolder,
        clearListeningHistory,
        exportLibraryBackup,
        importLibraryBackup,
        abLoop,
        sleepTimer,
        sleepRemainingSec,
        setEqPreset,
        setEqBandGain,
        saveCustomEqPreset,
        deleteCustomEqPreset,
        setCrossfadeSec,
        setPlaybackRate,
        setPitchSemitones,
        setLinkPitchTempo,
        resetTempoAndPitch,
        setCompactMode,
        setAmoledMode,
        setHazyMode,
        setHazyBlur,
        setLoopA,
        setLoopB,
        clearAbLoop,
        startSleepTimer,
        route,
        canGoBack: navState.index > 0,
        canGoForward: navState.index < navState.history.length - 1,
        navigate,
        goBack,
        goForward,
        searchQuery,
        setSearchQuery,
        addSearchHistory,
        clearSearchHistory,
        searchInputRef,
        isRightDrawerOpen,
        rightDrawerMode,
        openRightDrawer,
        toggleRightDrawer,
        closeRightDrawer,
        activeDeviceId,
        setActiveDeviceId,
        audioOutputDevices,
        selectAudioOutputDevice,
        isMiniplayer,
        setIsMiniplayer,
        isTheaterMode,
        setIsTheaterMode,
        isMobilePlayerOpen,
        setIsMobilePlayerOpen,
        isShortcutsOpen,
        setIsShortcutsOpen,
        toastMessage,
        showToast,
        getFrequencyData,
        getWaveformData,
        beginScrub,
        commitScrub,
        playTrack,
        playPlaylist,
        togglePlay,
        seek,
        setVolume,
        toggleMute,
        nextTrack,
        prevTrack,
        toggleShuffle,
        cycleRepeat,
        playNextInQueue,
        addToQueue,
        removeFromQueue,
        reorderQueue,
        clearQueue,
        moveQueueItem,
        shuffleQueue,
        reverseQueue,
        saveQueueAsPlaylist,
        toggleLikeTrack,
        toggleFollowArtist,
        toggleSavePlaylist,
        toggleSaveAlbum,
        togglePinPlaylist,
        createPlaylist,
        importM3uPlaylist,
        deletePlaylist,
        createFolder,
        renameFolder,
        deleteFolder,
        movePlaylistToFolder,
        renamePlaylist,
        updatePlaylistCover,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        reorderPlaylistTracks,
        removeTrackFromLibrary,
        updateTrackMetadata,
        toggleTrackExplicit,
        renameTrackFile,
        updateTrackLyrics,
        fetchCoverForTrack,
        fetchMissingCoversBatch,
        isFetchingCovers,
        designingCoverPlaylistId,
        openCoverDesigner,
        closeCoverDesigner,
        isWelcomeOpen,
        openWelcomeTour,
        completeWelcomeTour,
        checkMissingFiles,
        removeMissingTracks,
        addCustomSmartRule,
        deleteCustomSmartRule,
        importBrowserAudioFiles,
        handleDroppedFiles,
        pickNativeAudioFiles,
        pickNativeAudioFolder,
        rescanWatchedFolders,
        fileInputRef,
        folderInputRef
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg,.aac,.opus,.aiff,.aif,.lrc,.txt"
        multiple
        className="hidden"
        onChange={e => {
          if (e.target.files) importBrowserAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        // @ts-expect-error webkitdirectory supported in Chromium/Electron
        webkitdirectory=""
        className="hidden"
        onChange={e => {
          if (e.target.files) importBrowserAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      {children}
    </PlayerContext.Provider>
  );
};

export const usePlayer = () => {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
};
