import { useState, useEffect, useCallback, useRef } from 'react';
import { Track, LyricLine, AudioSettings, PersistedAppState } from '../../types';
import { fetchOnlineLyrics, clearLyricsCacheForTrack } from '../../utils/lyricsService';
import {
  fetchOnlineCoverArt,
  isGenericArtist,
  isGenericAlbum,
  isMessyOrGenericTitle,
} from '../../utils/coverArtService';

interface UseOnlineEnrichmentDeps {
  tracks: Track[];
  tracksRef: React.MutableRefObject<Track[]>;
  currentTrack: Track | null;
  currentTrackRef: React.MutableRefObject<Track | null>;
  settings: AudioSettings;
  settingsRef: React.MutableRefObject<AudioSettings>;
  setTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  setCurrentTrack: React.Dispatch<React.SetStateAction<Track | null>>;
  setCustomTracksMeta: React.Dispatch<
    React.SetStateAction<PersistedAppState['customTracksMeta']>
  >;
  updateTrackMetadata: (
    trackIds: string[],
    patch: Partial<
      Pick<
        Track,
        'title' | 'artist' | 'album' | 'genre' | 'year' | 'trackNumber' | 'coverUrl' | 'explicit'
      >
    >,
    silent?: boolean
  ) => void;
  showToast: (msg: string) => void;
}

export function useOnlineEnrichment({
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
}: UseOnlineEnrichmentDeps) {
  const [isFetchingLyrics, setIsFetchingLyrics] = useState(false);
  const [lyricsStatusText, setLyricsStatusText] = useState<string | null>(null);
  const [isFetchingCovers, setIsFetchingCovers] = useState(false);

  const lyricsFetchAttemptedRef = useRef<Set<string>>(new Set());
  const coverFetchAttemptedRef = useRef<Set<string>>(new Set());
  const lyricsFetchTokenRef = useRef(0);

  const updateTrackLyrics = useCallback(
    (trackId: string, lyrics: LyricLine[], offsetSec?: number) => {
      setTracks(prev =>
        prev.map(t =>
          t.id === trackId
            ? { ...t, lyrics, ...(offsetSec !== undefined ? { lyricsOffsetSec: offsetSec } : {}) }
            : t
        )
      );
      setCustomTracksMeta(prev => ({
        ...(prev || {}),
        [trackId]: {
          ...(prev?.[trackId] || {}),
          lyrics,
          ...(offsetSec !== undefined ? { lyricsOffsetSec: offsetSec } : {}),
        },
      }));
      if (currentTrackRef.current?.id === trackId) {
        setCurrentTrack(prev =>
          prev
            ? { ...prev, lyrics, ...(offsetSec !== undefined ? { lyricsOffsetSec: offsetSec } : {}) }
            : prev
        );
      }
    },
    [currentTrackRef, setCurrentTrack, setCustomTracksMeta, setTracks]
  );

  const fetchLyricsForTrack = useCallback(
    async (track: Track, force = false): Promise<boolean> => {
      if (!track || (settingsRef.current.lyricsSource === 'local' && !force)) {
        return false;
      }
      const token = ++lyricsFetchTokenRef.current;
      if (force) {
        clearLyricsCacheForTrack(track.id);
        lyricsFetchAttemptedRef.current.delete(track.id);
      }
      setIsFetchingLyrics(true);
      setLyricsStatusText(null);
      try {
        const res = await fetchOnlineLyrics(track, force);
        if (token !== lyricsFetchTokenRef.current) return false;
        if (res && res.lines.length > 0) {
          updateTrackLyrics(track.id, res.lines, track.lyricsOffsetSec || 0);
          setLyricsStatusText(res.sourceLabel);
          if (force) showToast(`Fetched lyrics (${res.sourceLabel})`);
          return true;
        }
        if (force) showToast('No matching lyrics found on LRCLIB');
        return false;
      } finally {
        if (token === lyricsFetchTokenRef.current) {
          setIsFetchingLyrics(false);
        }
      }
    },
    [settingsRef, updateTrackLyrics, showToast]
  );

  useEffect(() => {
    setLyricsStatusText(null);
    if (!currentTrack) return;
    if (currentTrack.lyrics && currentTrack.lyrics.length > 0) return;
    if (settings.lyricsSource === 'local') return;
    if (lyricsFetchAttemptedRef.current.has(currentTrack.id)) return;

    lyricsFetchAttemptedRef.current.add(currentTrack.id);
    void fetchLyricsForTrack(currentTrack, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, currentTrack?.lyrics?.length, settings.lyricsSource, fetchLyricsForTrack]);

  const fetchCoverForTrack = useCallback(
    async (track: Track, force = false): Promise<string | null> => {
      if (!track || (!force && coverFetchAttemptedRef.current.has(track.id))) {
        return null;
      }
      coverFetchAttemptedRef.current.add(track.id);

      if (
        window.electronAPI?.findLocalCover &&
        track.sourceKey &&
        !track.sourceKey.startsWith('blob:') &&
        !track.sourceKey.startsWith('http') &&
        !track.coverUrl
      ) {
        try {
          const localCover = await window.electronAPI.findLocalCover(track.sourceKey);
          if (localCover) {
            updateTrackMetadata([track.id], { coverUrl: localCover });
            if (!isGenericArtist(track.artist) && !isGenericAlbum(track.album)) {
              return localCover;
            }
          }
        } catch {
          // ignore
        }
      }

      try {
        const match = await fetchOnlineCoverArt({
          artist: track.artist,
          album: track.album,
          title: track.title,
        });
        if (match) {
          const patch: Partial<
            Pick<Track, 'title' | 'artist' | 'album' | 'genre' | 'year' | 'trackNumber' | 'coverUrl'>
          > = {};
          if (match.coverUrl && !track.coverUrl) {
            patch.coverUrl = match.coverUrl;
          }
          if (isGenericArtist(track.artist) && match.artistName) {
            patch.artist = match.artistName;
          }
          if (isGenericAlbum(track.album) && match.albumName) {
            patch.album = match.albumName;
          }
          if ((!track.year || track.year === 0) && match.releaseYear) {
            patch.year = match.releaseYear;
          }
          if (!track.genre && match.genre) {
            patch.genre = match.genre;
          }
          if (match.trackTitle && isMessyOrGenericTitle(track.title)) {
            patch.title = match.trackTitle;
          }
          if (match.trackNumber && !track.trackNumber) {
            patch.trackNumber = match.trackNumber;
          }
          if (Object.keys(patch).length > 0) {
            updateTrackMetadata([track.id], patch, true);
          }
          return match.coverUrl || track.coverUrl || null;
        }
      } catch (err) {
        console.warn('Cover art and metadata fetch error for track:', track.title, err);
      }
      return null;
    },
    [updateTrackMetadata]
  );

  const trackNeedsEnrichment = useCallback((t?: Track | null): boolean => {
    if (!t) return false;
    return !t.coverUrl || isGenericArtist(t.artist) || isGenericAlbum(t.album);
  }, []);

  useEffect(() => {
    if (!currentTrack) return;
    if (!trackNeedsEnrichment(currentTrack)) return;
    if (coverFetchAttemptedRef.current.has(currentTrack.id)) return;
    void fetchCoverForTrack(currentTrack, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentTrack?.id,
    currentTrack?.coverUrl,
    currentTrack?.artist,
    currentTrack?.album,
    fetchCoverForTrack,
    trackNeedsEnrichment,
  ]);

  useEffect(() => {
    let cancelled = false;
    const pendingEnrichment = tracks.filter(
      t => trackNeedsEnrichment(t) && !coverFetchAttemptedRef.current.has(t.id)
    );
    if (pendingEnrichment.length === 0) return;

    const timer = setTimeout(async () => {
      for (let i = 0; i < pendingEnrichment.length; i += 2) {
        if (cancelled) break;
        const slice = pendingEnrichment.slice(i, i + 2);
        await Promise.allSettled(slice.map(t => fetchCoverForTrack(t, false)));
        await new Promise(r => setTimeout(r, 200));
      }
    }, 1200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tracks, fetchCoverForTrack, trackNeedsEnrichment]);

  const fetchMissingCoversBatch = useCallback(
    async (
      onProgress?: (done: number, total: number, found: number) => void
    ): Promise<{ found: number; total: number }> => {
      const missing = tracksRef.current.filter(t => trackNeedsEnrichment(t));
      if (missing.length === 0) {
        showToast('All tracks already have album artwork loaded!');
        return { found: 0, total: 0 };
      }

      setIsFetchingCovers(true);
      let foundCount = 0;
      let doneCount = 0;
      const total = missing.length;

      try {
        for (let i = 0; i < missing.length; i += 2) {
          const chunk = missing.slice(i, i + 2);
          await Promise.allSettled(
            chunk.map(async t => {
              coverFetchAttemptedRef.current.delete(t.id);
              const url = await fetchCoverForTrack(t, true);
              if (url) foundCount++;
              doneCount++;
              onProgress?.(doneCount, total, foundCount);
              return url;
            })
          );
          await new Promise(r => setTimeout(r, 150));
        }
        showToast(`Scan complete: Found ${foundCount} artwork(s) for ${total} tracks!`);
        return { found: foundCount, total };
      } finally {
        setIsFetchingCovers(false);
      }
    },
    [fetchCoverForTrack, showToast, trackNeedsEnrichment, tracksRef]
  );

  return {
    isFetchingLyrics,
    lyricsStatusText,
    isFetchingCovers,
    updateTrackLyrics,
    fetchLyricsForTrack,
    fetchCoverForTrack,
    fetchMissingCoversBatch,
  };
}
