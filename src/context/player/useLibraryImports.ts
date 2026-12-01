import { useCallback, useRef } from 'react';
import { Track, Playlist, NativeAudioItem, PersistedAppState } from '../../types';
import { platform } from '../../platform';
import { parseBrowserAudioFile } from '../../utils/audioMetadata';
import { extractDominantColor } from '../../utils/colorExtract';
import {
  saveBrowserAudioTrack,
  loadBrowserAudioTracks,
  saveWebDirectoryHandle,
  loadWebDirectoryHandles,
  collectFilesFromWebDirectoryHandle,
} from '../../utils/storage';
import { AUDIO_EXT_RE, hashString, makeArtistId } from './constants';

interface UseLibraryImportsDeps {
  tracks: Track[];
  tracksRef: React.MutableRefObject<Track[]>;
  currentTrackRef: React.MutableRefObject<Track | null>;
  watchedFolders: string[];
  missingTrackIds: string[];
  setTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  setPlaylists: React.Dispatch<React.SetStateAction<Playlist[]>>;
  setSavedPlaylistIds: React.Dispatch<React.SetStateAction<string[]>>;
  setWatchedFolders: React.Dispatch<React.SetStateAction<string[]>>;
  setMissingTrackIds: React.Dispatch<React.SetStateAction<string[]>>;
  setDisconnectedDriveTrackIds: React.Dispatch<React.SetStateAction<string[]>>;
  setCustomTracksMeta: React.Dispatch<
    React.SetStateAction<PersistedAppState['customTracksMeta']>
  >;
  setCurrentTrack: React.Dispatch<React.SetStateAction<Track | null>>;
  setIsImporting: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (msg: string) => void;
}

export function useLibraryImports({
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
}: UseLibraryImportsDeps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const mapNativeItemsToTracks = useCallback(async (items: NativeAudioItem[]): Promise<Track[]> => {
    const out: Track[] = [];
    for (const item of items) {
      let accentColor = item.accentColor || '#282828';
      if (item.coverUrl && (!item.accentColor || item.accentColor === '#282828')) {
        accentColor = await extractDominantColor(item.coverUrl);
      }
      out.push({
        id: item.id,
        sourceKey: item.sourceKey || item.id,
        title: item.title,
        artist: item.artist || 'Unknown Artist',
        artistId: makeArtistId(item.artist || 'Unknown Artist'),
        album: item.album || 'Local Files',
        trackNumber: item.trackNumber,
        year: item.year,
        genre: item.genre,
        bitrate: item.bitrate,
        sampleRate: item.sampleRate,
        bitDepth: item.bitDepth,
        codec: item.codec,
        fileSize: item.fileSize,
        duration: item.duration || 0,
        plays: 'Local',
        dateAdded: 'Just now',
        addedAt: Date.now(),
        coverUrl: item.coverUrl || '',
        audioUrl: item.audioUrl,
        accentColor,
        category: 'Music',
        lyrics: item.lyrics,
      });
    }
    return out;
  }, []);

  const addLocalTracksToLibrary = useCallback(
    async (newTracks: Track[], silent = false) => {
      if (newTracks.length === 0) {
        if (!silent) showToast('No supported audio files found');
        return;
      }

      const existingIds = new Set(tracksRef.current.map(t => t.id));
      const existingKeys = new Set(
        tracksRef.current.map(t => t.sourceKey).filter((k): k is string => Boolean(k))
      );
      const batchSeen = new Set<string>();
      const uniqueTracks: Track[] = [];
      let skipped = 0;

      for (const t of newTracks) {
        const key = t.sourceKey || t.id;
        if (existingIds.has(t.id) || existingKeys.has(key) || batchSeen.has(t.id) || batchSeen.has(key)) {
          skipped++;
          if (t.audioUrl.startsWith('blob:')) URL.revokeObjectURL(t.audioUrl);
          continue;
        }
        batchSeen.add(t.id);
        batchSeen.add(key);
        uniqueTracks.push(t);
      }

      if (uniqueTracks.length === 0) {
        if (!silent) {
          showToast(
            `All ${skipped} selected ${skipped === 1 ? 'track is' : 'tracks are'} already in your library`
          );
        }
        return;
      }

      setTracks(prev => {
        const seen = new Set(prev.map(t => t.id));
        const toAdd = uniqueTracks.filter(t => !seen.has(t.id));
        return toAdd.length > 0 ? [...prev, ...toAdd] : prev;
      });

      setPlaylists(prev => {
        const localIdx = prev.findIndex(p => p.isLocalFiles);
        const ids = uniqueTracks.map(t => t.id);
        if (localIdx !== -1) {
          const updated = [...prev];
          updated[localIdx] = {
            ...updated[localIdx],
            trackIds: Array.from(new Set([...updated[localIdx].trackIds, ...ids])),
          };
          return updated;
        }
        const localPl: Playlist = {
          id: 'local-files',
          title: 'Local Files',
          description: 'Audio files loaded from your device.',
          owner: 'This Device',
          type: 'playlist',
          category: 'Music',
          coverUrl: uniqueTracks.find(t => t.coverUrl)?.coverUrl || '',
          accentColor: uniqueTracks.find(t => t.accentColor !== '#282828')?.accentColor || '#065f46',
          isLocalFiles: true,
          trackIds: Array.from(new Set(ids)),
        };
        return [prev[0], localPl, ...prev.slice(1)];
      });

      setSavedPlaylistIds(prev => (prev.includes('local-files') ? prev : [...prev, 'local-files']));

      if (!silent) {
        showToast(
          skipped > 0
            ? `Added ${uniqueTracks.length} ${uniqueTracks.length === 1 ? 'track' : 'tracks'} (${skipped} duplicate skipped)`
            : `Imported ${uniqueTracks.length} ${uniqueTracks.length === 1 ? 'track' : 'tracks'}`
        );
      }
    },
    [setPlaylists, setSavedPlaylistIds, setTracks, showToast, tracksRef]
  );

  const importBrowserAudioFiles = useCallback(
    (files: FileList | File[]) => {
      const allFiles = Array.from(files);
      const lyricsMap = new Map<string, File>();
      for (const f of allFiles) {
        if (/\.lrc$/i.test(f.name)) {
          const stem = f.name.replace(/\.lrc$/i, '').toLowerCase();
          lyricsMap.set(stem, f);
        } else if (/\.txt$/i.test(f.name)) {
          const stem = f.name.replace(/\.txt$/i, '').toLowerCase();
          if (!lyricsMap.has(stem)) lyricsMap.set(stem, f);
        }
      }

      const audioFiles = allFiles.filter(f => AUDIO_EXT_RE.test(f.name) || f.type.startsWith('audio/'));
      if (audioFiles.length === 0) {
        showToast('No supported audio files found (.mp3, .wav, .flac, .m4a, .ogg)');
        return;
      }

      setIsImporting(true);
      void (async () => {
        try {
          const parsedTracks: Track[] = [];
          const CONCURRENCY = 4;
          for (let i = 0; i < audioFiles.length; i += CONCURRENCY) {
            const batch = audioFiles.slice(i, i + CONCURRENCY);
            const built = await Promise.all(
              batch.map(async f => {
                const sourceKey = `${f.name}::${f.size}::${f.lastModified}`;
                const id = `file-${hashString(sourceKey)}`;
                const stem = f.name.replace(AUDIO_EXT_RE, '').toLowerCase();
                const lrcFile = lyricsMap.get(stem);
                const lrcText = lrcFile ? await lrcFile.text().catch(() => undefined) : undefined;
                const meta = await parseBrowserAudioFile(f, lrcText);

                const track: Track = {
                  id,
                  sourceKey,
                  title: meta.title,
                  artist: meta.artist,
                  artistId: makeArtistId(meta.artist),
                  album: meta.album,
                  trackNumber: meta.trackNumber,
                  year: meta.year,
                  genre: meta.genre,
                  bitrate: meta.bitrate,
                  sampleRate: meta.sampleRate,
                  bitDepth: meta.bitDepth,
                  codec: meta.codec,
                  fileSize: f.size,
                  duration: meta.duration,
                  plays: 'Local',
                  dateAdded: 'Just now',
                  addedAt: Date.now(),
                  coverUrl: meta.coverUrl,
                  audioUrl: URL.createObjectURL(f),
                  accentColor: meta.accentColor,
                  category: 'Music',
                  lyrics: meta.lyrics,
                };
                await saveBrowserAudioTrack(track, f);
                return track;
              })
            );
            parsedTracks.push(...built);
          }
          await addLocalTracksToLibrary(parsedTracks);
        } finally {
          setIsImporting(false);
        }
      })();
    },
    [addLocalTracksToLibrary, setIsImporting, showToast]
  );

  const pickNativeAudioFiles = useCallback(async () => {
    if (window.electronAPI?.pickAudioFiles) {
      setIsImporting(true);
      try {
        const items = await window.electronAPI.pickAudioFiles();
        if (items.length > 0) {
          const mapped = await mapNativeItemsToTracks(items);
          await addLocalTracksToLibrary(mapped);
        }
      } finally {
        setIsImporting(false);
      }
      return;
    }
    fileInputRef.current?.click();
  }, [addLocalTracksToLibrary, mapNativeItemsToTracks, setIsImporting]);

  const pickNativeAudioFolder = useCallback(async () => {
    if (window.electronAPI?.pickAudioFolder) {
      setIsImporting(true);
      try {
        const res = await window.electronAPI.pickAudioFolder();
        if (res) {
          const resWithPaths = res as typeof res & { folderPaths?: string[] };
          const newPaths =
            resWithPaths.folderPaths && resWithPaths.folderPaths.length > 0
              ? resWithPaths.folderPaths
              : [res.folderPath];
          setWatchedFolders(prev => Array.from(new Set([...prev, ...newPaths])));
          if (res.items.length > 0) {
            const mapped = await mapNativeItemsToTracks(res.items);
            await addLocalTracksToLibrary(mapped);
            showToast(`Imported ${res.items.length} track(s)`);
          } else {
            showToast('Folder watched (no audio files found yet)');
          }
        }
      } finally {
        setIsImporting(false);
      }
      return;
    }

    const winWithPicker = window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
    };
    if (!platform.isAndroid && typeof winWithPicker.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await winWithPicker.showDirectoryPicker({ mode: 'read' });
        await saveWebDirectoryHandle(dirHandle.name, dirHandle);
        setWatchedFolders(prev => (prev.includes(dirHandle.name) ? prev : [...prev, dirHandle.name]));
        const files = await collectFilesFromWebDirectoryHandle(dirHandle);
        if (files.length > 0) {
          importBrowserAudioFiles(files);
        } else {
          showToast('Folder saved (no audio files found)');
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          folderInputRef.current?.click();
        }
      }
      return;
    }

    folderInputRef.current?.click();
  }, [addLocalTracksToLibrary, importBrowserAudioFiles, mapNativeItemsToTracks, setIsImporting, setWatchedFolders, showToast]);

  const rescanWatchedFolders = useCallback(async () => {
    if (window.electronAPI?.scanWatchedFolders) {
      if (watchedFolders.length === 0) return;
      setIsImporting(true);
      try {
        const items = await window.electronAPI.scanWatchedFolders(watchedFolders);
        if (items.length > 0) {
          const mapped = await mapNativeItemsToTracks(items);
          await addLocalTracksToLibrary(mapped);
        }
      } finally {
        setIsImporting(false);
      }
      return;
    }

    const handles = await loadWebDirectoryHandles();
    if (handles.length === 0) return;
    setIsImporting(true);
    try {
      const collected: File[] = [];
      for (const entry of handles) {
        const handleAny = entry.handle as unknown as {
          queryPermission?: (opts: { mode: string }) => Promise<string>;
          requestPermission?: (opts: { mode: string }) => Promise<string>;
        };
        let perm = await handleAny.queryPermission?.({ mode: 'read' });
        if (perm !== 'granted') {
          perm = await handleAny.requestPermission?.({ mode: 'read' });
        }
        if (perm === 'granted') {
          await collectFilesFromWebDirectoryHandle(entry.handle, collected);
        }
      }
      if (collected.length > 0) {
        importBrowserAudioFiles(collected);
      } else {
        showToast('Watched folders checked — no new audio files found');
      }
    } finally {
      setIsImporting(false);
    }
  }, [addLocalTracksToLibrary, importBrowserAudioFiles, mapNativeItemsToTracks, setIsImporting, showToast, watchedFolders]);

  const handleDroppedFiles = useCallback(
    async (dt: DataTransfer) => {
      const files = Array.from(dt.files || []);
      if (files.length === 0) return;
      if (window.electronAPI?.scanDroppedPaths && window.electronAPI.getPathForFile) {
        const paths = files.map(f => window.electronAPI!.getPathForFile!(f)).filter(Boolean);
        if (paths.length > 0) {
          setIsImporting(true);
          try {
            const res = await window.electronAPI.scanDroppedPaths(paths);
            if (res.folders.length > 0) {
              setWatchedFolders(prev => Array.from(new Set([...prev, ...res.folders])));
            }
            if (res.items.length > 0) {
              const mapped = await mapNativeItemsToTracks(res.items);
              await addLocalTracksToLibrary(mapped);
            }
          } finally {
            setIsImporting(false);
          }
          return;
        }
      }
      importBrowserAudioFiles(files);
    },
    [addLocalTracksToLibrary, importBrowserAudioFiles, mapNativeItemsToTracks, setIsImporting, setWatchedFolders]
  );

  const checkMissingFiles = useCallback(async () => {
    if (window.electronAPI?.checkMissingFiles) {
      const paths = tracksRef.current
        .map(t => t.sourceKey)
        .filter((p): p is string => Boolean(p && !p.includes('::')));
      const result = await window.electronAPI.checkMissingFiles(paths);
      let missingPaths = new Set<string>();
      let disconnectedPaths = new Set<string>();

      if (result && typeof result === 'object' && !Array.isArray(result)) {
        missingPaths = new Set(result.missingPaths || []);
        disconnectedPaths = new Set(result.disconnectedDrivePaths || []);
      } else if (Array.isArray(result)) {
        missingPaths = new Set(result);
      }

      const missingIds = tracksRef.current
        .filter(t => t.sourceKey && missingPaths.has(t.sourceKey))
        .map(t => t.id);
      const disconnectedIds = tracksRef.current
        .filter(t => t.sourceKey && disconnectedPaths.has(t.sourceKey))
        .map(t => t.id);

      setMissingTrackIds(missingIds);
      setDisconnectedDriveTrackIds(disconnectedIds);

      if (disconnectedIds.length > 0 && missingIds.length > 0) {
        showToast(`${missingIds.length} missing files, ${disconnectedIds.length} on disconnected USB drive`);
      } else if (disconnectedIds.length > 0) {
        showToast(`${disconnectedIds.length} tracks on disconnected external drive (preserved)`);
      } else if (missingIds.length > 0) {
        showToast(`Found ${missingIds.length} missing ${missingIds.length === 1 ? 'file' : 'files'}`);
      } else {
        showToast('All local library files verified intact');
      }
      return missingIds.length;
    }

    const stored = await loadBrowserAudioTracks().catch(() => []);
    const storedIds = new Set(stored.map(t => t.id));
    const missingIds = tracksRef.current
      .filter(t => !t.audioUrl || (!storedIds.has(t.id) && !t.audioUrl.startsWith('blob:')))
      .map(t => t.id);
    setMissingTrackIds(missingIds);
    showToast(
      missingIds.length === 0
        ? `All ${tracksRef.current.length} local tracks verified intact`
        : `Found ${missingIds.length} broken track reference(s)`
    );
    return missingIds.length;
  }, [setDisconnectedDriveTrackIds, setMissingTrackIds, showToast, tracksRef]);

  const removeMissingTracks = useCallback(() => {
    if (missingTrackIds.length === 0) return;
    const missSet = new Set(missingTrackIds);
    setTracks(prev => prev.filter(t => !missSet.has(t.id)));
    setPlaylists(prev =>
      prev.map(p => ({ ...p, trackIds: p.trackIds.filter(id => !missSet.has(id)) }))
    );
    setMissingTrackIds([]);
    showToast(`Removed ${missSet.size} missing track references`);
  }, [missingTrackIds, setMissingTrackIds, setPlaylists, setTracks, showToast]);

  const updateTrackMetadata = useCallback(
    (
      trackIds: string[],
      patch: Partial<
        Pick<Track, 'title' | 'artist' | 'album' | 'genre' | 'year' | 'trackNumber' | 'coverUrl' | 'explicit'>
      >,
      silent = false
    ) => {
      const idSet = new Set(trackIds);
      setTracks(prev =>
        prev.map(t => {
          if (!idSet.has(t.id)) return t;
          const nextArtist = patch.artist !== undefined ? patch.artist : t.artist;
          return {
            ...t,
            ...patch,
            artistId: makeArtistId(nextArtist || 'Unknown Artist'),
          };
        })
      );
      setCustomTracksMeta(prev => {
        const next = { ...(prev || {}) };
        for (const id of trackIds) {
          next[id] = { ...(next[id] || {}), ...patch };
        }
        return next;
      });
      if (currentTrackRef.current && idSet.has(currentTrackRef.current.id)) {
        setCurrentTrack(prev => (prev ? { ...prev, ...patch } : prev));
      }
      if (window.electronAPI?.writeId3Tags) {
        const affectedTracks = tracks.filter(t => idSet.has(t.id));
        for (const t of affectedTracks) {
          if (t.sourceKey && t.sourceKey.toLowerCase().endsWith('.mp3')) {
            window.electronAPI
              .writeId3Tags(t.sourceKey, {
                ...patch,
                coverUrl: patch.coverUrl,
                coverDataUrl: patch.coverUrl,
              })
              .catch(() => {});
          }
        }
      }
      if (!silent) {
        showToast(`Updated metadata for ${trackIds.length} ${trackIds.length === 1 ? 'track' : 'tracks'}`);
      }
    },
    [currentTrackRef, setCurrentTrack, setCustomTracksMeta, setTracks, showToast, tracks]
  );

  const toggleTrackExplicit = useCallback(
    (trackId: string) => {
      const track = tracksRef.current.find(t => t.id === trackId);
      if (!track) return;
      const nextExplicit = !track.explicit;
      updateTrackMetadata([trackId], { explicit: nextExplicit });
      showToast(
        nextExplicit ? `Marked "${track.title}" as Explicit` : `Removed Explicit tag from "${track.title}"`
      );
    },
    [showToast, tracksRef, updateTrackMetadata]
  );

  const renameTrackFile = useCallback(
    async (trackId: string, newTitle: string): Promise<boolean> => {
      const target = tracks.find(t => t.id === trackId);
      if (!target) return false;
      const cleanTitle = newTitle.trim() || target.title;
      updateTrackMetadata([trackId], { title: cleanTitle });

      if (window.electronAPI?.renameFile && target.sourceKey && !target.sourceKey.startsWith('idb:')) {
        try {
          const res = await window.electronAPI.renameFile(target.sourceKey, cleanTitle);
          if (res.success && res.newPath) {
            setTracks(prev => prev.map(t => (t.id === trackId ? { ...t, sourceKey: res.newPath } : t)));
            showToast(`Renamed file on disk to ${res.newFileName || cleanTitle}`);
            return true;
          } else if (res.error) {
            showToast(`Metadata updated, disk rename failed: ${res.error}`);
            return false;
          }
        } catch (err) {
          console.error('Failed to rename file on disk:', err);
        }
      }

      showToast(`Track renamed to "${cleanTitle}"`);
      return true;
    },
    [setTracks, showToast, tracks, updateTrackMetadata]
  );

  return {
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
  };
}
