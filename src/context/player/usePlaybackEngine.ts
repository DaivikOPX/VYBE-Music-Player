import { useCallback, useEffect, useRef } from 'react';
import { Track, AudioSettings, ListeningStats } from '../../types';
import { PitchShifterController } from '../../utils/pitchShifter';
import { AbLoopState, SleepTimerMode } from './constants';

interface UsePlaybackEngineDeps {
  decksRef: React.MutableRefObject<[HTMLAudioElement, HTMLAudioElement] | null>;
  activeDeckIdxRef: React.MutableRefObject<0 | 1>;
  audioCtxRef: React.MutableRefObject<AudioContext | null>;
  deckGainNodesRef: React.MutableRefObject<[GainNode, GainNode] | null>;
  pitchShifterRef: React.MutableRefObject<PitchShifterController | null>;
  crossfadeActiveRef: React.MutableRefObject<boolean>;
  preloadedNextRef: React.MutableRefObject<{
    forTrackId: string;
    targetTrack: Track;
    fromQueue: boolean;
    deckIdx: 0 | 1;
  } | null>;
  tracksRef: React.MutableRefObject<Track[]>;
  currentTrackRef: React.MutableRefObject<Track | null>;
  contextTracksRef: React.MutableRefObject<Track[]>;
  queueRef: React.MutableRefObject<Track[]>;
  repeatModeRef: React.MutableRefObject<'off' | 'all' | 'one'>;
  isShuffleRef: React.MutableRefObject<boolean>;
  volumeRef: React.MutableRefObject<number>;
  isMutedRef: React.MutableRefObject<boolean>;
  settingsRef: React.MutableRefObject<AudioSettings>;
  abLoopRef: React.MutableRefObject<AbLoopState>;
  sleepTimer: SleepTimerMode;
  sleepTimerRef: React.MutableRefObject<SleepTimerMode>;
  isScrubbingRef: React.MutableRefObject<boolean>;
  pendingSeekRef: React.MutableRefObject<number | null>;
  playSessionRef: React.MutableRefObject<number>;
  durationRef: React.MutableRefObject<number>;
  getActiveAudio: () => HTMLAudioElement | null;
  ensureAudioGraph: () => void;
  recordTrackPlay: (trackId: string) => void;
  setTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  setQueue: React.Dispatch<React.SetStateAction<Track[]>>;
  setCurrentTrack: React.Dispatch<React.SetStateAction<Track | null>>;
  setContextTracks: React.Dispatch<React.SetStateAction<Track[]>>;
  setActivePlaylistId: React.Dispatch<React.SetStateAction<string | null>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setAbLoop: React.Dispatch<React.SetStateAction<AbLoopState>>;
  setSleepTimer: React.Dispatch<React.SetStateAction<SleepTimerMode>>;
  setSleepRemainingSec: React.Dispatch<React.SetStateAction<number | null>>;
  setListeningStats: React.Dispatch<React.SetStateAction<ListeningStats>>;
  setVolumeState: React.Dispatch<React.SetStateAction<number>>;
  setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;
  setIsShuffle: React.Dispatch<React.SetStateAction<boolean>>;
  setRepeatMode: React.Dispatch<React.SetStateAction<'off' | 'all' | 'one'>>;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  showToast: (msg: string) => void;
}

export function usePlaybackEngine(deps: UsePlaybackEngineDeps) {
  const {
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
  } = deps;

  const playTrack = useCallback(
    (
      track: Track,
      list?: Track[],
      playlistId?: string | null,
      isCrossfadeTransition = false
    ) => {
      if (!decksRef.current) return;
      ensureAudioGraph();

      const sessionId = ++playSessionRef.current;
      pendingSeekRef.current = null;
      crossfadeActiveRef.current = false;
      preloadedNextRef.current = null;
      setAbLoop({ a: null, b: null });
      setCurrentTrack(track);
      if (list) setContextTracks(list);
      if (playlistId !== undefined) setActivePlaylistId(playlistId);
      setCurrentTime(0);
      setDuration(track.duration || 0);
      recordTrackPlay(track.id);
      if (settingsRef.current.desktopNotifications) {
        window.electronAPI?.showNotification?.(track.title, `${track.artist} • ${track.album}`);
      }

      const prevIdx = activeDeckIdxRef.current;
      const nextIdx: 0 | 1 = isCrossfadeTransition ? (prevIdx === 0 ? 1 : 0) : prevIdx;
      const prevDeck = decksRef.current[prevIdx];
      const targetDeck = decksRef.current[nextIdx];
      const cfSec = isCrossfadeTransition ? settingsRef.current.crossfadeSec : 0;

      if (!isCrossfadeTransition) {
        decksRef.current[0].pause();
        decksRef.current[1].pause();
      }

      activeDeckIdxRef.current = nextIdx;
      if (
        track.audioUrl.startsWith('http://') ||
        track.audioUrl.startsWith('https://') ||
        track.audioUrl.startsWith('local-audio://')
      ) {
        targetDeck.crossOrigin = 'anonymous';
      } else {
        targetDeck.removeAttribute('crossorigin');
      }
      targetDeck.src = track.audioUrl;
      targetDeck.currentTime = 0;
      targetDeck.muted = isMutedRef.current;
      targetDeck.volume = isMutedRef.current ? 0 : volumeRef.current;
      targetDeck.playbackRate = settingsRef.current.playbackRate;
      targetDeck.preservesPitch = !settingsRef.current.linkPitchTempo;
      targetDeck.load();

      if (cfSec > 0 && isCrossfadeTransition && deckGainNodesRef.current && audioCtxRef.current) {
        const now = audioCtxRef.current.currentTime;
        const gOut = deckGainNodesRef.current[prevIdx].gain;
        const gIn = deckGainNodesRef.current[nextIdx].gain;
        gOut.cancelScheduledValues(now);
        gOut.setValueAtTime(gOut.value, now);
        gOut.linearRampToValueAtTime(0, now + cfSec);

        gIn.cancelScheduledValues(now);
        gIn.setValueAtTime(0.01, now);
        gIn.linearRampToValueAtTime(1, now + cfSec);

        window.setTimeout(() => {
          if (activeDeckIdxRef.current !== prevIdx) {
            prevDeck.pause();
            prevDeck.currentTime = 0;
            gOut.setValueAtTime(1, audioCtxRef.current?.currentTime || 0);
          }
        }, cfSec * 1000 + 80);
      } else if (deckGainNodesRef.current && audioCtxRef.current) {
        const now = audioCtxRef.current.currentTime;
        deckGainNodesRef.current[0].gain.setValueAtTime(1, now);
        deckGainNodesRef.current[1].gain.setValueAtTime(1, now);
      }

      targetDeck.play().catch(err => {
        if (playSessionRef.current !== sessionId) return;
        if (err?.name !== 'AbortError') {
          setIsPlaying(false);
          showToast(`Could not play "${track.title}"`);
        }
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ensureAudioGraph, recordTrackPlay, showToast]
  );

  const advanceTrack = useCallback(
    (isCrossfade: boolean, isManualSkip: boolean) => {
      const crossfade = isCrossfade === true;
      const cur = currentTrackRef.current;
      const activeAudio = getActiveAudio();

      if (
        isManualSkip &&
        !crossfade &&
        !settingsRef.current.privateSession &&
        cur &&
        activeAudio &&
        Number.isFinite(activeAudio.duration) &&
        activeAudio.duration > 10 &&
        activeAudio.currentTime < activeAudio.duration - 5
      ) {
        setListeningStats(prev => ({
          ...prev,
          totalSkips: (prev.totalSkips || 0) + 1,
          skipCounts: {
            ...(prev.skipCounts || {}),
            [cur.id]: ((prev.skipCounts || {})[cur.id] || 0) + 1,
          },
        }));
      }

      const q = queueRef.current;
      if (q.length > 0) {
        const [nextFromQ, ...rest] = q;
        setQueue(rest);
        playTrack(nextFromQ, undefined, undefined, crossfade);
        return;
      }
      if (sleepTimerRef.current?.kind === 'end-of-queue') {
        setSleepTimer(null);
        setSleepRemainingSec(null);
        activeAudio?.pause();
        setIsPlaying(false);
        showToast('Queue ended: playback stopped');
        return;
      }
      const pool = contextTracksRef.current.length > 0 ? contextTracksRef.current : tracksRef.current;
      if (!cur || pool.length === 0) return;

      const idx = pool.findIndex(t => t.id === cur.id);
      if (isShuffleRef.current && pool.length > 1) {
        let randIdx = idx;
        while (randIdx === idx) {
          randIdx = Math.floor(Math.random() * pool.length);
        }
        playTrack(pool[randIdx], undefined, undefined, crossfade);
        return;
      }

      const nextIdx = idx + 1;
      if (nextIdx >= pool.length) {
        if (repeatModeRef.current === 'all') {
          playTrack(pool[0], undefined, undefined, crossfade);
        } else {
          activeAudio?.pause();
          setIsPlaying(false);
          setCurrentTime(0);
        }
        return;
      }
      playTrack(pool[nextIdx], undefined, undefined, crossfade);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playTrack, getActiveAudio]
  );

  const nextTrack = useCallback(() => {
    advanceTrack(false, true);
  }, [advanceTrack]);

  const nextTrackRef = useRef(advanceTrack);
  nextTrackRef.current = advanceTrack;

  const prevTrack = useCallback(() => {
    const audio = getActiveAudio();
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const pool = contextTracksRef.current.length > 0 ? contextTracksRef.current : tracksRef.current;
    const cur = currentTrackRef.current;
    if (!cur || pool.length === 0) return;
    const idx = pool.findIndex(t => t.id === cur.id);
    const prevIdx = (idx - 1 + pool.length) % pool.length;
    playTrack(pool[prevIdx]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playTrack, getActiveAudio]);

  useEffect(() => {
    const d0 = new Audio();
    const d1 = new Audio();
    d0.preload = 'metadata';
    d1.preload = 'metadata';
    decksRef.current = [d0, d1];
    const pitchShifterCtrl = pitchShifterRef;
    const audioCtxHolder = audioCtxRef;

    const attach = (deck: HTMLAudioElement, idx: 0 | 1) => {
      const isActive = () => activeDeckIdxRef.current === idx;

      const onPlay = () => {
        if (isActive()) setIsPlaying(true);
      };
      const onPause = () => {
        if (isActive() && !crossfadeActiveRef.current) setIsPlaying(false);
      };
      const onLoadedMetadata = () => {
        if (!isActive()) return;
        if (Number.isFinite(deck.duration) && deck.duration > 0) {
          setDuration(deck.duration);
          const cur = currentTrackRef.current;
          if (cur && Math.abs((cur.duration || 0) - deck.duration) > 0.5) {
            setTracks(prev => prev.map(t => (t.id === cur.id ? { ...t, duration: deck.duration } : t)));
          }
        }
        if (pendingSeekRef.current !== null) {
          const target = Math.max(0, Math.min(pendingSeekRef.current, deck.duration || 0));
          deck.currentTime = target;
          setCurrentTime(target);
          pendingSeekRef.current = null;
        }
      };
      const onTimeUpdate = () => {
        if (!isActive() || isScrubbingRef.current) return;
        const t = deck.currentTime;
        setCurrentTime(t);

        const loop = abLoopRef.current;
        if (loop.a !== null && loop.b !== null && loop.b > loop.a + 0.25 && t >= loop.b) {
          deck.currentTime = loop.a;
          setCurrentTime(loop.a);
          return;
        }

        const cf = settingsRef.current.crossfadeSec;
        if (
          cf > 0 &&
          !crossfadeActiveRef.current &&
          repeatModeRef.current !== 'one' &&
          Number.isFinite(deck.duration) &&
          deck.duration > cf + 2 &&
          deck.duration - t <= cf
        ) {
          crossfadeActiveRef.current = true;
          nextTrackRef.current(true, false);
        } else if (
          cf === 0 &&
          settingsRef.current.gaplessPlayback !== false &&
          repeatModeRef.current !== 'one' &&
          !sleepTimerRef.current &&
          Number.isFinite(deck.duration) &&
          deck.duration > 5 &&
          deck.duration - t <= 4.2 &&
          decksRef.current
        ) {
          const cur = currentTrackRef.current;
          const idleIdx: 0 | 1 = idx === 0 ? 1 : 0;
          if (cur && (!preloadedNextRef.current || preloadedNextRef.current.forTrackId !== cur.id)) {
            let targetTrack: Track | null = null;
            let fromQueue = false;
            const q = queueRef.current;
            if (q.length > 0) {
              targetTrack = q[0];
              fromQueue = true;
            } else {
              const pool =
                contextTracksRef.current.length > 0 ? contextTracksRef.current : tracksRef.current;
              const curIdx = pool.findIndex(item => item.id === cur.id);
              if (pool.length > 0 && curIdx >= 0) {
                if (isShuffleRef.current && pool.length > 1) {
                  let randIdx = curIdx;
                  while (randIdx === curIdx) {
                    randIdx = Math.floor(Math.random() * pool.length);
                  }
                  targetTrack = pool[randIdx];
                } else if (curIdx + 1 < pool.length) {
                  targetTrack = pool[curIdx + 1];
                } else if (repeatModeRef.current === 'all') {
                  targetTrack = pool[0];
                }
              }
            }

            if (targetTrack && targetTrack.audioUrl) {
              const idleDeck = decksRef.current[idleIdx];
              idleDeck.pause();
              if (
                targetTrack.audioUrl.startsWith('http://') ||
                targetTrack.audioUrl.startsWith('https://') ||
                targetTrack.audioUrl.startsWith('local-audio://')
              ) {
                idleDeck.crossOrigin = 'anonymous';
              } else {
                idleDeck.removeAttribute('crossorigin');
              }
              idleDeck.preload = 'auto';
              idleDeck.src = targetTrack.audioUrl;
              idleDeck.currentTime = 0;
              idleDeck.muted = isMutedRef.current;
              idleDeck.volume = isMutedRef.current ? 0 : volumeRef.current;
              idleDeck.playbackRate = settingsRef.current.playbackRate;
              idleDeck.preservesPitch = !settingsRef.current.linkPitchTempo;
              idleDeck.load();
              preloadedNextRef.current = {
                forTrackId: cur.id,
                targetTrack,
                fromQueue,
                deckIdx: idleIdx,
              };
            }
          }
        }
      };
      const onEnded = () => {
        if (!isActive()) return;
        if (sleepTimerRef.current?.kind === 'end-of-track') {
          setSleepTimer(null);
          setSleepRemainingSec(null);
          setIsPlaying(false);
          showToast('Sleep timer paused playback');
          return;
        }
        if (sleepTimerRef.current?.kind === 'end-of-queue' && queueRef.current.length === 0) {
          setSleepTimer(null);
          setSleepRemainingSec(null);
          setIsPlaying(false);
          showToast('Queue ended: sleep timer stopped playback');
          return;
        }
        if (repeatModeRef.current === 'one') {
          deck.currentTime = 0;
          deck.play().catch(() => setIsPlaying(false));
        } else if (
          settingsRef.current.crossfadeSec === 0 &&
          settingsRef.current.gaplessPlayback !== false &&
          preloadedNextRef.current &&
          decksRef.current
        ) {
          const pre = preloadedNextRef.current;
          const cur = currentTrackRef.current;
          const idleDeck = decksRef.current[pre.deckIdx];
          if (
            cur &&
            pre.forTrackId === cur.id &&
            pre.deckIdx !== idx &&
            idleDeck.src &&
            idleDeck.readyState >= 2
          ) {
            preloadedNextRef.current = null;
            const sessionId = ++playSessionRef.current;
            pendingSeekRef.current = null;
            crossfadeActiveRef.current = false;
            setAbLoop({ a: null, b: null });

            activeDeckIdxRef.current = pre.deckIdx;
            if (deckGainNodesRef.current && audioCtxRef.current) {
              const now = audioCtxRef.current.currentTime;
              deckGainNodesRef.current[0].gain.setValueAtTime(1, now);
              deckGainNodesRef.current[1].gain.setValueAtTime(1, now);
            }
            idleDeck.muted = isMutedRef.current;
            idleDeck.volume = isMutedRef.current ? 0 : volumeRef.current;
            idleDeck.playbackRate = settingsRef.current.playbackRate;
            idleDeck.preservesPitch = !settingsRef.current.linkPitchTempo;

            if (pre.fromQueue) {
              setQueue(prev => (prev[0]?.id === pre.targetTrack.id ? prev.slice(1) : prev));
            }
            setCurrentTrack(pre.targetTrack);
            setCurrentTime(0);
            setDuration(
              Number.isFinite(idleDeck.duration) && idleDeck.duration > 0
                ? idleDeck.duration
                : pre.targetTrack.duration || 0
            );
            recordTrackPlay(pre.targetTrack.id);
            if (settingsRef.current.desktopNotifications) {
              window.electronAPI?.showNotification?.(
                pre.targetTrack.title,
                `${pre.targetTrack.artist} • ${pre.targetTrack.album}`
              );
            }
            idleDeck.play().catch(err => {
              if (playSessionRef.current !== sessionId) return;
              if (err?.name !== 'AbortError') {
                setIsPlaying(false);
                showToast(`Could not play "${pre.targetTrack.title}"`);
              }
            });
            return;
          }
          preloadedNextRef.current = null;
          nextTrackRef.current(false, false);
        } else {
          preloadedNextRef.current = null;
          nextTrackRef.current(false, false);
        }
      };
      const onError = () => {
        if (isActive() && deck.src) {
          setIsPlaying(false);
          const title = currentTrackRef.current?.title;
          if (title) showToast(`Unable to play "${title}" (file unavailable or unsupported)`);
        }
      };

      deck.addEventListener('play', onPlay);
      deck.addEventListener('pause', onPause);
      deck.addEventListener('loadedmetadata', onLoadedMetadata);
      deck.addEventListener('timeupdate', onTimeUpdate);
      deck.addEventListener('ended', onEnded);
      deck.addEventListener('error', onError);

      return () => {
        deck.pause();
        deck.src = '';
        deck.removeEventListener('play', onPlay);
        deck.removeEventListener('pause', onPause);
        deck.removeEventListener('loadedmetadata', onLoadedMetadata);
        deck.removeEventListener('timeupdate', onTimeUpdate);
        deck.removeEventListener('ended', onEnded);
        deck.removeEventListener('error', onError);
      };
    };

    const cleanup0 = attach(d0, 0);
    const cleanup1 = attach(d1, 1);

    return () => {
      cleanup0();
      cleanup1();
      pitchShifterCtrl.current?.dispose();
      pitchShifterCtrl.current = null;
      void audioCtxHolder.current?.close().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast, recordTrackPlay]);

  useEffect(() => {
    if (!sleepTimer || sleepTimer.kind !== 'until') {
      setSleepRemainingSec(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endAt - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      if (rem <= 0) {
        getActiveAudio()?.pause();
        setIsPlaying(false);
        setSleepTimer(null);
        setSleepRemainingSec(null);
        showToast('Sleep timer stopped playback');
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer, getActiveAudio, showToast, setIsPlaying, setSleepTimer, setSleepRemainingSec]);

  const togglePlay = useCallback(() => {
    const audio = getActiveAudio();
    const cur = currentTrackRef.current;
    if (!audio || !cur) {
      if (tracksRef.current.length > 0) {
        playTrack(tracksRef.current[0], tracksRef.current);
      }
      return;
    }
    ensureAudioGraph();
    if (!audio.paused) {
      audio.pause();
    } else {
      audio.play().catch(() => setIsPlaying(false));
    }
  }, [currentTrackRef, ensureAudioGraph, getActiveAudio, playTrack, setIsPlaying, tracksRef]);

  const seek = useCallback(
    (seconds: number) => {
      const audio = getActiveAudio();
      const maxDur = durationRef.current || audio?.duration || 0;
      const clamped = Math.max(0, Math.min(seconds, maxDur));
      setCurrentTime(clamped);
      if (!audio) return;
      if (audio.readyState >= 1) {
        audio.currentTime = clamped;
      } else {
        pendingSeekRef.current = clamped;
      }
    },
    [durationRef, getActiveAudio, pendingSeekRef, setCurrentTime]
  );

  const beginScrub = useCallback(() => {
    isScrubbingRef.current = true;
  }, [isScrubbingRef]);

  const commitScrub = useCallback(
    (seconds: number) => {
      isScrubbingRef.current = false;
      seek(seconds);
    },
    [isScrubbingRef, seek]
  );

  const setVolume = useCallback(
    (val: number) => {
      const v = Math.max(0, Math.min(1, val));
      setVolumeState(v);
      if (v > 0) setIsMuted(false);
      if (decksRef.current) {
        decksRef.current[0].volume = v;
        decksRef.current[1].volume = v;
      }
    },
    [decksRef, setIsMuted, setVolumeState]
  );

  const toggleMute = useCallback(() => {
    setIsMuted(prev => {
      const next = !prev;
      if (decksRef.current) {
        decksRef.current[0].volume = next ? 0 : volumeRef.current;
        decksRef.current[1].volume = next ? 0 : volumeRef.current;
      }
      return next;
    });
  }, [decksRef, setIsMuted, volumeRef]);

  const toggleShuffle = useCallback(() => {
    preloadedNextRef.current = null;
    setIsShuffle(prev => {
      showToast(!prev ? 'Shuffle enabled' : 'Shuffle disabled');
      return !prev;
    });
  }, [preloadedNextRef, setIsShuffle, showToast]);

  const cycleRepeat = useCallback(() => {
    preloadedNextRef.current = null;
    setRepeatMode(prev => {
      const next = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      showToast(next === 'off' ? 'Repeat off' : next === 'all' ? 'Repeat all' : 'Repeat one');
      return next;
    });
  }, [preloadedNextRef, setRepeatMode, showToast]);

  return {
    playTrack,
    advanceTrack,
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
  };
}
