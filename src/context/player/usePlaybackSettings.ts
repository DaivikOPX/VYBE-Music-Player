import { useCallback, useEffect } from 'react';
import {
  Track,
  Playlist,
  PlaylistFolder,
  AudioSettings,
  UserProfile,
  PersistedAppState,
  ListeningStats,
  SmartRuleConfig,
} from '../../types';
import { deleteWebDirectoryHandle } from '../../utils/storage';
import {
  EQ_PRESETS,
  DEFAULT_SETTINGS,
  DEFAULT_PROFILE,
  AbLoopState,
  SleepTimerMode,
  getLocalDayKey,
} from './constants';

interface UsePlaybackSettingsDeps {
  settings: AudioSettings;
  settingsRef: React.MutableRefObject<AudioSettings>;
  profile: UserProfile;
  watchedFolders: string[];
  playlists: Playlist[];
  folders: PlaylistFolder[];
  smartRules: SmartRuleConfig[];
  likedTrackIds: string[];
  followedArtistIds: string[];
  savedAlbumIds: string[];
  playCounts: Record<string, number>;
  lastPlayedMap: Record<string, number>;
  listeningStats: ListeningStats;
  searchHistory: string[];
  recentlyPlayedIds: string[];
  currentTrackRef: React.MutableRefObject<Track | null>;
  currentTimeRef: React.MutableRefObject<number>;
  decksRef: React.MutableRefObject<[HTMLAudioElement, HTMLAudioElement] | null>;
  audioCtxRef: React.MutableRefObject<AudioContext | null>;
  getActiveAudio: () => HTMLAudioElement | null;
  setSettings: React.Dispatch<React.SetStateAction<AudioSettings>>;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  setLikedTrackIds: React.Dispatch<React.SetStateAction<string[]>>;
  setFollowedArtistIds: React.Dispatch<React.SetStateAction<string[]>>;
  setPlayCounts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setLastPlayedMap: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setRecentlyPlayedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSavedAlbumIds: React.Dispatch<React.SetStateAction<string[]>>;
  setFolders: React.Dispatch<React.SetStateAction<PlaylistFolder[]>>;
  setSmartRules: React.Dispatch<React.SetStateAction<SmartRuleConfig[]>>;
  setSearchHistory: React.Dispatch<React.SetStateAction<string[]>>;
  setListeningStats: React.Dispatch<React.SetStateAction<ListeningStats>>;
  setPlaylists: React.Dispatch<React.SetStateAction<Playlist[]>>;
  setWatchedFolders: React.Dispatch<React.SetStateAction<string[]>>;
  setAbLoop: React.Dispatch<React.SetStateAction<AbLoopState>>;
  setSleepTimer: React.Dispatch<React.SetStateAction<SleepTimerMode>>;
  setSleepRemainingSec: React.Dispatch<React.SetStateAction<number | null>>;
  setActiveDeviceId: React.Dispatch<React.SetStateAction<string>>;
  setAudioOutputDevices: React.Dispatch<
    React.SetStateAction<{ deviceId: string; label: string }[]>
  >;
  showToast: (msg: string) => void;
}

export function usePlaybackSettings(deps: UsePlaybackSettingsDeps) {
  const {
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
  } = deps;

  const setEqPreset = useCallback(
    (preset: string) => {
      const customMap = settingsRef.current.customEqPresets || {};
      const gains = customMap[preset] || EQ_PRESETS[preset] || EQ_PRESETS.Flat;
      setSettings(prev => ({ ...prev, eqPreset: preset, eqGains: [...gains] }));
    },
    [setSettings, settingsRef]
  );

  const setEqBandGain = useCallback(
    (index: number, db: number) => {
      setSettings(prev => {
        const next = [...prev.eqGains];
        next[index] = Math.max(-12, Math.min(12, db));
        return { ...prev, eqPreset: 'Custom', eqGains: next };
      });
    },
    [setSettings]
  );

  const saveCustomEqPreset = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setSettings(prev => ({
        ...prev,
        eqPreset: trimmed,
        customEqPresets: {
          ...(prev.customEqPresets || {}),
          [trimmed]: [...prev.eqGains],
        },
      }));
      showToast(`Saved EQ preset "${trimmed}"`);
    },
    [setSettings, showToast]
  );

  const deleteCustomEqPreset = useCallback(
    (name: string) => {
      setSettings(prev => {
        const nextCustom = { ...(prev.customEqPresets || {}) };
        delete nextCustom[name];
        return {
          ...prev,
          eqPreset: prev.eqPreset === name ? 'Custom' : prev.eqPreset,
          customEqPresets: nextCustom,
        };
      });
      showToast(`Deleted EQ preset "${name}"`);
    },
    [setSettings, showToast]
  );

  const setCrossfadeSec = useCallback(
    (sec: number) => {
      setSettings(prev => ({ ...prev, crossfadeSec: Math.max(0, Math.min(12, sec)) }));
    },
    [setSettings]
  );

  const setPlaybackRate = useCallback(
    (rate: number) => {
      const clamped = Math.max(0.5, Math.min(2, Number(rate.toFixed(2))));
      setSettings(prev => ({
        ...prev,
        playbackRate: clamped,
        ...(prev.linkPitchTempo
          ? { pitchSemitones: Number((12 * Math.log2(clamped)).toFixed(1)) }
          : {}),
      }));
    },
    [setSettings]
  );

  const setPitchSemitones = useCallback(
    (semitones: number) => {
      const clamped = Math.max(-12, Math.min(12, Math.round(semitones * 2) / 2));
      setSettings(prev => {
        if (prev.linkPitchTempo) {
          const linkedRate = Math.max(0.5, Math.min(2, Number(Math.pow(2, clamped / 12).toFixed(2))));
          return {
            ...prev,
            playbackRate: linkedRate,
            pitchSemitones: Number((12 * Math.log2(linkedRate)).toFixed(1)),
          };
        }
        return { ...prev, pitchSemitones: clamped };
      });
    },
    [setSettings]
  );

  const setLinkPitchTempo = useCallback(
    (linked: boolean) => {
      setSettings(prev => {
        if (linked) {
          const derivedSt = Number((12 * Math.log2(prev.playbackRate || 1)).toFixed(1));
          return { ...prev, linkPitchTempo: true, pitchSemitones: derivedSt };
        }
        return { ...prev, linkPitchTempo: false };
      });
    },
    [setSettings]
  );

  const resetTempoAndPitch = useCallback(() => {
    setSettings(prev => ({
      ...prev,
      playbackRate: 1,
      pitchSemitones: 0,
    }));
  }, [setSettings]);

  const updateAudioSettings = useCallback(
    (patch: Partial<AudioSettings>) => {
      setSettings(prev => ({ ...prev, ...patch }));
    },
    [setSettings]
  );

  const importLibraryBackup = useCallback(
    (jsonText: string) => {
      try {
        const parsed = JSON.parse(jsonText) as Partial<PersistedAppState>;
        if (parsed.profile) setProfile({ ...DEFAULT_PROFILE, ...parsed.profile });
        if (parsed.settings) setSettings({ ...DEFAULT_SETTINGS, ...parsed.settings });
        if (Array.isArray(parsed.likedTrackIds)) setLikedTrackIds(parsed.likedTrackIds);
        if (Array.isArray(parsed.followedArtistIds)) setFollowedArtistIds(parsed.followedArtistIds);
        if (parsed.playCounts) setPlayCounts(parsed.playCounts);
        if (parsed.lastPlayedMap) setLastPlayedMap(parsed.lastPlayedMap);
        if (Array.isArray(parsed.recentlyPlayedIds)) setRecentlyPlayedIds(parsed.recentlyPlayedIds);
        if (Array.isArray(parsed.savedAlbumIds)) setSavedAlbumIds(parsed.savedAlbumIds);
        if (Array.isArray(parsed.folders)) setFolders(parsed.folders);
        if (Array.isArray(parsed.smartRules)) setSmartRules(parsed.smartRules);
        if (Array.isArray(parsed.searchHistory)) setSearchHistory(parsed.searchHistory);
        if (parsed.listeningStats) setListeningStats(parsed.listeningStats);
        if (Array.isArray(parsed.playlists)) {
          setPlaylists(prev => {
            const existingMap = new Map(prev.map(p => [p.id, p]));
            for (const incoming of parsed.playlists || []) {
              if (incoming.isUserCreated || incoming.pinned !== undefined) {
                existingMap.set(incoming.id, incoming);
              }
            }
            return Array.from(existingMap.values());
          });
        }
        showToast('Backup restored successfully');
      } catch {
        showToast('Invalid backup JSON file');
      }
    },
    [
      setFolders,
      setFollowedArtistIds,
      setLastPlayedMap,
      setLikedTrackIds,
      setListeningStats,
      setPlayCounts,
      setPlaylists,
      setProfile,
      setRecentlyPlayedIds,
      setSavedAlbumIds,
      setSearchHistory,
      setSettings,
      setSmartRules,
      showToast,
    ]
  );

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      setProfile(prev => ({ ...prev, ...patch }));
      showToast('Profile updated');
    },
    [setProfile, showToast]
  );

  const removeWatchedFolder = useCallback(
    (folder: string) => {
      setWatchedFolders(prev => prev.filter(f => f !== folder));
      void deleteWebDirectoryHandle(folder);
      showToast('Removed watched folder');
    },
    [setWatchedFolders, showToast]
  );

  const clearListeningHistory = useCallback(() => {
    setPlayCounts({});
    setLastPlayedMap({});
    setRecentlyPlayedIds([]);
    setListeningStats({
      totalListeningSec: 0,
      dailyListening: {},
      hourlyListening: {},
      skipCounts: {},
      totalSkips: 0,
      sessionCount: 0,
      totalSessionSec: 0,
      lastSessionAt: 0,
    });
    showToast('Listening history cleared');
  }, [setLastPlayedMap, setListeningStats, setPlayCounts, setRecentlyPlayedIds, showToast]);

  const addSearchHistory = useCallback(
    (q: string) => {
      const trimmed = q.trim();
      if (!trimmed) return;
      setSearchHistory(prev =>
        [trimmed, ...prev.filter(x => x.toLowerCase() !== trimmed.toLowerCase())].slice(0, 10)
      );
    },
    [setSearchHistory]
  );

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
    showToast('Search history cleared');
  }, [setSearchHistory, showToast]);

  const toggleSaveAlbum = useCallback(
    (albumId: string) => {
      setSavedAlbumIds(prev => {
        const has = prev.includes(albumId);
        showToast(has ? 'Removed from Favourite Albums' : 'Added to Favourite Albums');
        return has ? prev.filter(id => id !== albumId) : [...prev, albumId];
      });
    },
    [setSavedAlbumIds, showToast]
  );

  const addCustomSmartRule = useCallback(
    (rule: Omit<SmartRuleConfig, 'id'>) => {
      const created: SmartRuleConfig = { ...rule, id: `smart-${Date.now()}` };
      setSmartRules(prev => [...prev, created]);
      showToast(`Created smart playlist "${created.title}"`);
      return created;
    },
    [setSmartRules, showToast]
  );

  const deleteCustomSmartRule = useCallback(
    (id: string) => {
      setSmartRules(prev => prev.filter(r => r.id !== id));
      showToast('Deleted smart playlist');
    },
    [setSmartRules, showToast]
  );

  const exportLibraryBackup = useCallback(() => {
    const data = {
      exportedAt: new Date().toISOString(),
      profile,
      settings,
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
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vybe-offline-backup-${getLocalDayKey()}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Library backup exported');
  }, [
    profile,
    settings,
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
    showToast,
  ]);

  const setCompactMode = useCallback(
    (v: boolean) => {
      setSettings(prev => ({ ...prev, compactMode: v }));
    },
    [setSettings]
  );

  const setAmoledMode = useCallback(
    (v: boolean) => {
      setSettings(prev => ({ ...prev, amoledMode: v }));
    },
    [setSettings]
  );

  const setHazyMode = useCallback(
    (v: boolean) => {
      setSettings(prev => ({ ...prev, hazyMode: v }));
    },
    [setSettings]
  );

  const setHazyBlur = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(val)));
      setSettings(prev => ({ ...prev, hazyBlur: clamped }));
    },
    [setSettings]
  );

  const setLoopA = useCallback(() => {
    if (!currentTrackRef.current) return;
    const t = getActiveAudio()?.currentTime ?? currentTimeRef.current;
    setAbLoop(prev => ({ a: t, b: prev.b !== null && prev.b > t ? prev.b : null }));
    showToast(`Loop start A set at ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);
  }, [currentTimeRef, currentTrackRef, getActiveAudio, setAbLoop, showToast]);

  const setLoopB = useCallback(() => {
    if (!currentTrackRef.current) return;
    const t = getActiveAudio()?.currentTime ?? currentTimeRef.current;
    setAbLoop(prev => {
      const start = prev.a ?? 0;
      if (t <= start + 0.3) {
        showToast('Point B must be after Point A');
        return prev;
      }
      showToast('Looping A–B active');
      return { a: start, b: t };
    });
  }, [currentTimeRef, currentTrackRef, getActiveAudio, setAbLoop, showToast]);

  const clearAbLoop = useCallback(() => {
    setAbLoop({ a: null, b: null });
    showToast('A–B loop cleared');
  }, [setAbLoop, showToast]);

  const startSleepTimer = useCallback(
    (minutes: number | 'end-of-track' | 'end-of-queue' | null) => {
      if (minutes === null) {
        setSleepTimer(null);
        setSleepRemainingSec(null);
        showToast('Sleep timer turned off');
      } else if (minutes === 'end-of-track') {
        setSleepTimer({ kind: 'end-of-track' });
        setSleepRemainingSec(null);
        showToast('Playback will pause after this track');
      } else if (minutes === 'end-of-queue') {
        setSleepTimer({ kind: 'end-of-queue' });
        setSleepRemainingSec(null);
        showToast('Playback will stop when queue finishes');
      } else {
        setSleepTimer({ kind: 'until', endAt: Date.now() + minutes * 60 * 1000 });
        showToast(`Sleep timer set for ${minutes} min`);
      }
    },
    [setSleepRemainingSec, setSleepTimer, showToast]
  );

  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const refreshDevices = async () => {
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        const outputs = list
          .filter(d => d.kind === 'audiooutput' && d.deviceId)
          .map((d, idx) => ({
            deviceId: d.deviceId,
            label:
              d.label ||
              (d.deviceId === 'default' ? 'System Default Output' : `Audio Output ${idx + 1}`),
          }));
        if (outputs.length > 0) {
          setAudioOutputDevices(outputs);
        }
      } catch {
        // ignore restricted mediaDevices
      }
    };
    void refreshDevices();
    navigator.mediaDevices.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices.removeEventListener?.('devicechange', refreshDevices);
    };
  }, [setAudioOutputDevices]);

  const selectAudioOutputDevice = useCallback(
    async (deviceId: string, label?: string) => {
      setActiveDeviceId(deviceId);
      const sinkId = deviceId === 'dev-local' ? 'default' : deviceId;
      if (decksRef.current) {
        for (const deck of decksRef.current) {
          const withSink = deck as HTMLAudioElement & {
            setSinkId?: (id: string) => Promise<void>;
          };
          if (withSink.setSinkId) {
            await withSink.setSinkId(sinkId).catch(() => {});
          }
        }
      }
      const ctx = audioCtxRef.current as
        | (AudioContext & {
            setSinkId?: (id: string) => Promise<void>;
          })
        | null;
      if (ctx?.setSinkId) {
        await ctx.setSinkId(sinkId).catch(() => {});
      }
      showToast(`Output: ${label || 'Selected audio device'}`);
    },
    [audioCtxRef, decksRef, setActiveDeviceId, showToast]
  );

  return {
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
  };
}
