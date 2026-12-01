import { useCallback } from 'react';
import { Track, Playlist, PlaylistFolder, ViewRoute } from '../../types';
import { extractDominantColor } from '../../utils/colorExtract';
import { matchM3uTracks } from '../../utils/playlistUtils';
import { deleteBrowserAudioTrack } from '../../utils/storage';
import { AbLoopState } from './constants';

interface UseQueueAndLibraryActionsDeps {
  tracksRef: React.MutableRefObject<Track[]>;
  playlistsRef: React.MutableRefObject<Playlist[]>;
  currentTrackRef: React.MutableRefObject<Track | null>;
  queueRef: React.MutableRefObject<Track[]>;
  preloadedNextRef: React.MutableRefObject<unknown>;
  decksRef: React.MutableRefObject<[HTMLAudioElement, HTMLAudioElement] | null>;
  folders: PlaylistFolder[];
  profileDisplayName: string;
  setQueue: React.Dispatch<React.SetStateAction<Track[]>>;
  setPlaylists: React.Dispatch<React.SetStateAction<Playlist[]>>;
  setFolders: React.Dispatch<React.SetStateAction<PlaylistFolder[]>>;
  setLikedTrackIds: React.Dispatch<React.SetStateAction<string[]>>;
  setFollowedArtistIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSavedPlaylistIds: React.Dispatch<React.SetStateAction<string[]>>;
  setTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  setContextTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  setRecentlyPlayedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setPlayCounts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setCurrentTrack: React.Dispatch<React.SetStateAction<Track | null>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setAbLoop: React.Dispatch<React.SetStateAction<AbLoopState>>;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  navigate: (nextRoute: ViewRoute) => void;
  showToast: (msg: string) => void;
}

export function useQueueAndLibraryActions({
  tracksRef,
  playlistsRef,
  currentTrackRef,
  queueRef,
  preloadedNextRef,
  decksRef,
  folders,
  profileDisplayName,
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
}: UseQueueAndLibraryActionsDeps) {
  const playNextInQueue = useCallback(
    (track: Track) => {
      preloadedNextRef.current = null;
      setQueue(prev => [track, ...prev]);
      showToast(`Playing "${track.title}" next`);
    },
    [preloadedNextRef, setQueue, showToast]
  );

  const addToQueue = useCallback(
    (track: Track) => {
      preloadedNextRef.current = null;
      setQueue(prev => [...prev, track]);
      showToast(`Added "${track.title}" to queue`);
    },
    [preloadedNextRef, setQueue, showToast]
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      preloadedNextRef.current = null;
      setQueue(prev => prev.filter((_, i) => i !== index));
    },
    [preloadedNextRef, setQueue]
  );

  const reorderQueue = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx) return;
      preloadedNextRef.current = null;
      setQueue(prev => {
        const next = [...prev];
        const [moved] = next.splice(fromIdx, 1);
        if (!moved) return prev;
        next.splice(toIdx, 0, moved);
        return next;
      });
    },
    [preloadedNextRef, setQueue]
  );

  const clearQueue = useCallback(() => {
    preloadedNextRef.current = null;
    setQueue([]);
    showToast('Queue cleared');
  }, [preloadedNextRef, setQueue, showToast]);

  const moveQueueItem = useCallback(
    (fromIdx: number, toIdx: number) => {
      preloadedNextRef.current = null;
      setQueue(prev => {
        if (fromIdx < 0 || fromIdx >= prev.length || toIdx < 0 || toIdx >= prev.length || fromIdx === toIdx) {
          return prev;
        }
        const next = [...prev];
        const [item] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, item);
        return next;
      });
    },
    [preloadedNextRef, setQueue]
  );

  const shuffleQueue = useCallback(() => {
    preloadedNextRef.current = null;
    setQueue(prev => {
      if (prev.length <= 1) return prev;
      const shuffled = [...prev];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled;
    });
    showToast('Queue shuffled');
  }, [preloadedNextRef, setQueue, showToast]);

  const reverseQueue = useCallback(() => {
    preloadedNextRef.current = null;
    setQueue(prev => {
      if (prev.length <= 1) return prev;
      return [...prev].reverse();
    });
    showToast('Queue reversed');
  }, [preloadedNextRef, setQueue, showToast]);

  const saveQueueAsPlaylist = useCallback(
    (titleName?: string) => {
      const allTracks = currentTrackRef.current
        ? [currentTrackRef.current, ...queueRef.current]
        : [...queueRef.current];
      const name =
        titleName?.trim() ||
        `Queue - ${new Date().toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}`;
      const newPl: Playlist = {
        id: `pl-queue-${Date.now()}`,
        title: name,
        description: `Saved from playback queue (${allTracks.length} song${allTracks.length === 1 ? '' : 's'})`,
        owner: profileDisplayName || 'You',
        type: 'playlist',
        category: 'Music',
        coverUrl: allTracks[0]?.coverUrl || '',
        accentColor: allTracks[0]?.accentColor || '#1db954',
        isUserCreated: true,
        trackIds: allTracks.map(t => t.id),
      };
      setPlaylists(prev => [newPl, ...prev]);
      setSavedPlaylistIds(prev => [newPl.id, ...prev]);
      showToast(`Queue saved as playlist "${name}"`);
      return newPl;
    },
    [currentTrackRef, profileDisplayName, queueRef, setPlaylists, setSavedPlaylistIds, showToast]
  );

  const toggleLikeTrack = useCallback(
    (trackId: string) => {
      setLikedTrackIds(prev => {
        const exists = prev.includes(trackId);
        showToast(exists ? 'Removed from Liked Songs' : 'Added to Liked Songs');
        return exists ? prev.filter(id => id !== trackId) : Array.from(new Set([trackId, ...prev]));
      });
    },
    [setLikedTrackIds, showToast]
  );

  const toggleFollowArtist = useCallback(
    (artistId: string) => {
      setFollowedArtistIds(prev => {
        const exists = prev.includes(artistId);
        showToast(exists ? 'Removed from Your Library' : 'Saved to Your Library');
        return exists ? prev.filter(id => id !== artistId) : [...prev, artistId];
      });
    },
    [setFollowedArtistIds, showToast]
  );

  const toggleSavePlaylist = useCallback(
    (playlistId: string) => {
      setSavedPlaylistIds(prev => {
        const exists = prev.includes(playlistId);
        showToast(exists ? 'Removed from Your Library' : 'Saved to Your Library');
        return exists ? prev.filter(id => id !== playlistId) : [...prev, playlistId];
      });
    },
    [setSavedPlaylistIds, showToast]
  );

  const togglePinPlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists(prev =>
        prev.map(p => (p.id === playlistId ? { ...p, pinned: !p.pinned } : p))
      );
    },
    [setPlaylists]
  );

  const createFolder = useCallback(
    (name?: string) => {
      const f: PlaylistFolder = {
        id: `folder-${Date.now()}`,
        name: name?.trim() || `New Folder ${folders.length + 1}`,
      };
      setFolders(prev => [f, ...prev]);
      showToast(`Created folder "${f.name}"`);
      return f;
    },
    [folders.length, setFolders, showToast]
  );

  const renameFolder = useCallback(
    (folderId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      setFolders(prev => prev.map(f => (f.id === folderId ? { ...f, name: trimmed } : f)));
      showToast(`Folder renamed to "${trimmed}"`);
    },
    [setFolders, showToast]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      setFolders(prev => prev.filter(f => f.id !== folderId));
      setPlaylists(prev =>
        prev.map(p => (p.folderId === folderId ? { ...p, folderId: undefined } : p))
      );
      showToast('Folder removed');
    },
    [setFolders, setPlaylists, showToast]
  );

  const movePlaylistToFolder = useCallback(
    (playlistId: string, folderId: string | undefined) => {
      setPlaylists(prev => prev.map(p => (p.id === playlistId ? { ...p, folderId } : p)));
      showToast(folderId ? 'Moved playlist to folder' : 'Removed from folder');
    },
    [setPlaylists, showToast]
  );

  const createPlaylist = useCallback(
    (customTitle?: string, folderId?: string) => {
      const userCount = playlistsRef.current.filter(p => p.isUserCreated).length + 1;
      const newPl: Playlist = {
        id: `user-pl-${Date.now()}`,
        title: customTitle || `My Playlist #${userCount}`,
        description: 'Custom playlist in Your Library.',
        owner: 'You',
        type: 'playlist',
        category: 'Music',
        coverUrl: '',
        accentColor: '#282828',
        isUserCreated: true,
        folderId,
        trackIds: [],
      };
      setPlaylists(prev => [prev[0], newPl, ...prev.slice(1)]);
      setSavedPlaylistIds(prev => [newPl.id, ...prev]);
      navigate({ name: 'playlist', id: newPl.id });
      showToast(`Created "${newPl.title}"`);
      return newPl;
    },
    [navigate, playlistsRef, setPlaylists, setSavedPlaylistIds, showToast]
  );

  const importM3uPlaylist = useCallback(
    (name: string, content: string) => {
      const matched = matchM3uTracks(content, tracksRef.current);
      const cleanName = name.replace(/\.(m3u8?|txt)$/i, '').trim() || 'Imported Playlist';
      const newPl: Playlist = {
        id: `user-pl-${Date.now()}`,
        title: cleanName,
        description: `Imported playlist (${matched.length} matched local tracks).`,
        owner: 'You',
        type: 'playlist',
        category: 'Music',
        coverUrl: matched.find(t => t.coverUrl)?.coverUrl || '',
        accentColor: matched.find(t => t.accentColor !== '#282828')?.accentColor || '#282828',
        isUserCreated: true,
        trackIds: matched.map(t => t.id),
      };
      setPlaylists(prev => [prev[0], newPl, ...prev.slice(1)]);
      setSavedPlaylistIds(prev => [newPl.id, ...prev]);
      navigate({ name: 'playlist', id: newPl.id });
      showToast(
        matched.length > 0
          ? `Imported "${cleanName}" (${matched.length} tracks matched)`
          : `Created "${cleanName}" (0 local matches found)`
      );
      return matched.length;
    },
    [navigate, setPlaylists, setSavedPlaylistIds, showToast, tracksRef]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists(prev => prev.filter(p => p.id !== playlistId));
      setSavedPlaylistIds(prev => prev.filter(id => id !== playlistId));
      navigate({ name: 'home' });
      showToast('Playlist deleted');
    },
    [navigate, setPlaylists, setSavedPlaylistIds, showToast]
  );

  const renamePlaylist = useCallback(
    (playlistId: string, title: string, description?: string) => {
      setPlaylists(prev =>
        prev.map(p =>
          p.id === playlistId
            ? {
                ...p,
                title: title.trim() || p.title,
                description: description !== undefined ? description : p.description,
              }
            : p
        )
      );
      showToast('Playlist details updated');
    },
    [setPlaylists, showToast]
  );

  const updatePlaylistCover = useCallback(
    async (playlistId: string, coverUrl: string) => {
      const accentColor = await extractDominantColor(coverUrl);
      setPlaylists(prev =>
        prev.map(p => (p.id === playlistId ? { ...p, coverUrl, accentColor } : p))
      );
      showToast('Playlist cover updated');
    },
    [setPlaylists, showToast]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      const pl = playlistsRef.current.find(p => p.id === playlistId);
      setPlaylists(prev =>
        prev.map(p =>
          p.id === playlistId && !p.trackIds.includes(trackId)
            ? { ...p, trackIds: [...p.trackIds, trackId] }
            : p
        )
      );
      if (pl) showToast(`Added to "${pl.title}"`);
    },
    [playlistsRef, setPlaylists, showToast]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      if (playlistId === 'liked-songs') {
        setLikedTrackIds(prev => prev.filter(id => id !== trackId));
        showToast('Removed from Liked Songs');
        return;
      }
      setPlaylists(prev =>
        prev.map(p =>
          p.id === playlistId ? { ...p, trackIds: p.trackIds.filter(id => id !== trackId) } : p
        )
      );
      showToast('Removed from playlist');
    },
    [setLikedTrackIds, setPlaylists, showToast]
  );

  const reorderPlaylistTracks = useCallback(
    (playlistId: string, fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx) return;
      if (playlistId === 'liked-songs') {
        setLikedTrackIds(prev => {
          const next = [...prev];
          const [moved] = next.splice(fromIdx, 1);
          if (!moved) return prev;
          next.splice(toIdx, 0, moved);
          return next;
        });
        return;
      }
      setPlaylists(prev =>
        prev.map(p => {
          if (p.id !== playlistId) return p;
          const next = [...p.trackIds];
          const [moved] = next.splice(fromIdx, 1);
          if (!moved) return p;
          next.splice(toIdx, 0, moved);
          return { ...p, trackIds: next };
        })
      );
    },
    [setLikedTrackIds, setPlaylists]
  );

  const removeTrackFromLibrary = useCallback(
    (trackId: string) => {
      const t = tracksRef.current.find(tr => tr.id === trackId);
      if (t?.audioUrl.startsWith('blob:')) URL.revokeObjectURL(t.audioUrl);
      void deleteBrowserAudioTrack(trackId);

      if (currentTrackRef.current?.id === trackId) {
        decksRef.current?.forEach(d => {
          d.pause();
          d.removeAttribute('src');
          d.load();
        });
        setAbLoop({ a: null, b: null });
        setCurrentTrack(null);
        setIsPlaying(false);
        setCurrentTime(0);
        setDuration(0);
      }

      setQueue(prev => prev.filter(q => q.id !== trackId));
      setContextTracks(prev => prev.filter(tr => tr.id !== trackId));
      setTracks(prev => prev.filter(tr => tr.id !== trackId));
      setLikedTrackIds(prev => prev.filter(id => id !== trackId));
      setRecentlyPlayedIds(prev => prev.filter(id => id !== trackId));
      setPlayCounts(prev => {
        if (!(trackId in prev)) return prev;
        const copy = { ...prev };
        delete copy[trackId];
        return copy;
      });
      setPlaylists(prev =>
        prev.map(p => ({ ...p, trackIds: p.trackIds.filter(id => id !== trackId) }))
      );
      showToast('Removed track from library');
    },
    [
      currentTrackRef,
      decksRef,
      setAbLoop,
      setContextTracks,
      setCurrentTime,
      setCurrentTrack,
      setDuration,
      setIsPlaying,
      setLikedTrackIds,
      setPlayCounts,
      setPlaylists,
      setQueue,
      setRecentlyPlayedIds,
      setTracks,
      showToast,
      tracksRef,
    ]
  );

  return {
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
  };
}
