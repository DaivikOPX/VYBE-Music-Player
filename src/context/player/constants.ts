import React from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  Track,
  Playlist,
  Artist,
  AlbumSummary,
  ViewRoute,
  RightDrawerMode,
  AudioSettings,
  UserProfile,
  PlaylistFolder,
  ListeningStats,
  LyricLine,
  SmartRuleConfig,
} from '../../types';

export interface LocalMediaPluginAPI {
  updateState(opts: {
    title: string;
    artist: string;
    album: string;
    isPlaying: boolean;
    durationMs: number;
    positionMs: number;
    coverDataUrl: string;
  }): Promise<void>;
  stopService(): Promise<void>;
  addListener(
    eventName: 'mediaControl',
    cb: (data: { action: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

export const LocalMedia = Capacitor.isNativePlatform()
  ? registerPlugin<LocalMediaPluginAPI>('LocalMedia')
  : null;

export const EQ_BANDS = [60, 170, 400, 1000, 3000, 10000] as const;

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0],
  'Bass Boost': [6, 4.5, 1.5, 0, 0, 0],
  Pop: [-1.5, 2, 4.5, 4, 1.5, -1],
  Rock: [4.5, 3, -1.5, -1, 2.5, 4.5],
  Electronic: [5, 3.5, 0.5, -1.5, 3, 5],
  Vocal: [-2, -1, 2.5, 5, 3.5, 0.5],
};

export const DEFAULT_SETTINGS: AudioSettings = {
  eqPreset: 'Flat',
  eqGains: [0, 0, 0, 0, 0, 0],
  crossfadeSec: 0,
  playbackRate: 1,
  pitchSemitones: 0,
  linkPitchTempo: false,
  compactMode: false,
  amoledMode: false,
  hazyMode: false,
  hazyBlur: 45,
  sidebarMode: 'pinned',
  preampDb: 0,
  showVisualizer: true,
  animationsEnabled: true,
  resumeOnStartup: true,
  closeToTray: false,
  showFormatBadges: false,
  gaplessPlayback: true,
  normalizeVolume: 'off',
  monoAudio: false,
  audioBalance: 0,
  privateSession: false,
  customEqPresets: {},
  viewMode: 'grid',
  desktopNotifications: false,
  startOnBoot: false,
  globalShortcuts: true,
  visualizerStyle: 'bars',
  zoomLevel: 100,
  lyricsSource: 'online',
  dynamicAccentColor: true,
};

export const DEFAULT_PROFILE: UserProfile = {
  displayName: 'Music Lover',
  avatarUrl: '',
  accentColor: '#2e77d0',
  bio: '',
};

export const AUDIO_EXT_RE = /\.(mp3|wav|ogg|flac|m4a|aac|opus|webm|aiff|aif)$/i;

export interface AbLoopState {
  a: number | null;
  b: number | null;
}

export type SleepTimerMode =
  | null
  | { kind: 'until'; endAt: number }
  | { kind: 'end-of-track' }
  | { kind: 'end-of-queue' };

export const hashString = (str: string): string => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
};

export const makeArtistId = (name: string): string =>
  `art-${hashString(name.trim().toLowerCase())}`;

export const getLocalDayKey = (d = new Date()): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export function deriveArtists(tracks: Track[]): Artist[] {
  const map = new Map<string, Artist>();
  for (const t of tracks) {
    const name = t.artist || 'Unknown Artist';
    const id = makeArtistId(name);
    const existing = map.get(id);
    if (existing) {
      existing.trackIds.push(t.id);
      if (t.album && !existing.albums.includes(t.album)) existing.albums.push(t.album);
      if (!existing.coverUrl && t.coverUrl) {
        existing.coverUrl = t.coverUrl;
        existing.accentColor = t.accentColor;
      }
    } else {
      map.set(id, {
        id,
        name,
        coverUrl: t.coverUrl,
        accentColor: t.accentColor || '#282828',
        trackIds: [t.id],
        albums: t.album ? [t.album] : [],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function deriveAlbums(tracks: Track[], savedAlbumIds: string[]): AlbumSummary[] {
  const map = new Map<string, AlbumSummary>();
  for (const t of tracks) {
    const rawAlbum = t.album?.trim();
    if (!rawAlbum || rawAlbum.toLowerCase() === 'local files' || rawAlbum.toLowerCase() === 'unknown') {
      continue;
    }
    const albumName = rawAlbum;
    const key = `${albumName.toLowerCase()}::${(t.artist || '').toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      existing.trackIds.push(t.id);
      if (!existing.coverUrl && t.coverUrl) {
        existing.coverUrl = t.coverUrl;
        existing.accentColor = t.accentColor;
      }
    } else {
      map.set(key, {
        id: `alb-${hashString(key)}`,
        name: albumName,
        artist: t.artist || 'Unknown Artist',
        artistId: makeArtistId(t.artist || 'Unknown Artist'),
        year: t.year,
        coverUrl: t.coverUrl,
        accentColor: t.accentColor || '#282828',
        trackIds: [t.id],
      });
    }
  }
  const allAlbums = Array.from(map.values());
  const realAlbums = allAlbums.filter(alb => {
    if (savedAlbumIds.includes(alb.id)) return true;
    return alb.trackIds.length > 1;
  });
  return realAlbums.sort((a, b) => a.name.localeCompare(b.name));
}

export interface PlayerContextType {
  tracks: Track[];
  playlists: Playlist[];
  folders: PlaylistFolder[];
  artists: Artist[];
  albums: AlbumSummary[];
  watchedFolders: string[];
  likedTrackIds: string[];
  followedArtistIds: string[];
  savedPlaylistIds: string[];
  savedAlbumIds: string[];
  playCounts: Record<string, number>;
  lastPlayedMap: Record<string, number>;
  recentlyPlayedIds: string[];
  searchHistory: string[];
  listeningStats: ListeningStats;
  smartRules: SmartRuleConfig[];
  missingTrackIds: string[];
  disconnectedDriveTrackIds: string[];
  isImporting: boolean;

  currentTrack: Track | null;
  activePlaylistId: string | null;
  contextTracks: Track[];
  queue: Track[];
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  isShuffle: boolean;
  repeatMode: 'off' | 'all' | 'one';

  settings: AudioSettings;
  activeAccentColor: string;
  isFetchingLyrics: boolean;
  lyricsStatusText: string | null;
  fetchLyricsForTrack: (track: Track, force?: boolean) => Promise<boolean>;
  updateAudioSettings: (patch: Partial<AudioSettings>) => void;
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;
  removeWatchedFolder: (folder: string) => void;
  clearListeningHistory: () => void;
  exportLibraryBackup: () => void;
  importLibraryBackup: (jsonText: string) => void;
  abLoop: AbLoopState;
  sleepTimer: SleepTimerMode;
  sleepRemainingSec: number | null;
  setEqPreset: (preset: string) => void;
  setEqBandGain: (index: number, db: number) => void;
  saveCustomEqPreset: (name: string) => void;
  deleteCustomEqPreset: (name: string) => void;
  setCrossfadeSec: (sec: number) => void;
  setPlaybackRate: (rate: number) => void;
  setPitchSemitones: (semitones: number) => void;
  setLinkPitchTempo: (linked: boolean) => void;
  resetTempoAndPitch: () => void;
  setCompactMode: (v: boolean) => void;
  setAmoledMode: (v: boolean) => void;
  setHazyMode: (v: boolean) => void;
  setHazyBlur: (val: number) => void;
  setLoopA: () => void;
  setLoopB: () => void;
  clearAbLoop: () => void;
  startSleepTimer: (minutes: number | 'end-of-track' | 'end-of-queue' | null) => void;
  moveQueueItem: (fromIdx: number, toIdx: number) => void;
  shuffleQueue: () => void;
  reverseQueue: () => void;
  saveQueueAsPlaylist: (titleName?: string) => Playlist;

  route: ViewRoute;
  canGoBack: boolean;
  canGoForward: boolean;
  navigate: (nextRoute: ViewRoute) => void;
  goBack: () => void;
  goForward: () => void;

  searchQuery: string;
  setSearchQuery: (q: string) => void;
  addSearchHistory: (q: string) => void;
  clearSearchHistory: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;

  isRightDrawerOpen: boolean;
  rightDrawerMode: RightDrawerMode;
  openRightDrawer: (mode: RightDrawerMode) => void;
  toggleRightDrawer: (mode: RightDrawerMode) => void;
  closeRightDrawer: () => void;
  activeDeviceId: string;
  setActiveDeviceId: (id: string) => void;
  audioOutputDevices: { deviceId: string; label: string }[];
  selectAudioOutputDevice: (deviceId: string, label?: string) => Promise<void>;
  isMiniplayer: boolean;
  setIsMiniplayer: (v: boolean) => void;
  isTheaterMode: boolean;
  setIsTheaterMode: (v: boolean) => void;
  isMobilePlayerOpen: boolean;
  setIsMobilePlayerOpen: (v: boolean) => void;
  isShortcutsOpen: boolean;
  setIsShortcutsOpen: (v: boolean) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  getFrequencyData: (target: Uint8Array<ArrayBuffer>) => boolean;
  getWaveformData: (target: Uint8Array<ArrayBuffer>) => boolean;

  beginScrub: () => void;
  commitScrub: (seconds: number) => void;

  playTrack: (track: Track, list?: Track[], playlistId?: string | null) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  togglePlay: () => void;
  seek: (seconds: number) => void;
  setVolume: (val: number) => void;
  toggleMute: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  playNextInQueue: (track: Track) => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  reorderQueue: (fromIdx: number, toIdx: number) => void;
  clearQueue: () => void;
  toggleLikeTrack: (trackId: string) => void;
  toggleFollowArtist: (artistId: string) => void;
  toggleSavePlaylist: (playlistId: string) => void;
  toggleSaveAlbum: (albumId: string) => void;
  togglePinPlaylist: (playlistId: string) => void;
  createPlaylist: (title?: string, folderId?: string) => Playlist;
  importM3uPlaylist: (name: string, content: string) => number;
  deletePlaylist: (playlistId: string) => void;
  createFolder: (name?: string) => PlaylistFolder;
  renameFolder: (folderId: string, name: string) => void;
  deleteFolder: (folderId: string) => void;
  movePlaylistToFolder: (playlistId: string, folderId: string | undefined) => void;
  renamePlaylist: (playlistId: string, title: string, description?: string) => void;
  updatePlaylistCover: (playlistId: string, coverUrl: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  reorderPlaylistTracks: (playlistId: string, fromIdx: number, toIdx: number) => void;
  removeTrackFromLibrary: (trackId: string) => void;
  updateTrackMetadata: (
    trackIds: string[],
    patch: Partial<Pick<Track, 'title' | 'artist' | 'album' | 'genre' | 'year' | 'trackNumber' | 'coverUrl' | 'explicit'>>,
    silent?: boolean
  ) => void;
  designingCoverPlaylistId: string | null;
  openCoverDesigner: (playlistId: string) => void;
  closeCoverDesigner: () => void;
  isWelcomeOpen: boolean;
  openWelcomeTour: () => void;
  completeWelcomeTour: () => void;
  toggleTrackExplicit: (trackId: string) => void;
  renameTrackFile: (trackId: string, newTitle: string) => Promise<boolean>;
  updateTrackLyrics: (trackId: string, lyrics: LyricLine[], offsetSec?: number) => void;
  fetchCoverForTrack: (track: Track, force?: boolean) => Promise<string | null>;
  fetchMissingCoversBatch: (
    onProgress?: (done: number, total: number, found: number) => void
  ) => Promise<{ found: number; total: number }>;
  isFetchingCovers: boolean;
  checkMissingFiles: () => Promise<number>;
  removeMissingTracks: () => void;
  addCustomSmartRule: (rule: Omit<SmartRuleConfig, 'id'>) => SmartRuleConfig;
  deleteCustomSmartRule: (id: string) => void;
  importBrowserAudioFiles: (files: FileList | File[]) => void;
  handleDroppedFiles: (dataTransfer: DataTransfer) => Promise<void>;
  pickNativeAudioFiles: () => Promise<void>;
  pickNativeAudioFolder: () => Promise<void>;
  rescanWatchedFolders: () => Promise<void>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  folderInputRef: React.RefObject<HTMLInputElement | null>;
}
