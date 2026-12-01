import { useCallback, useEffect, useRef } from 'react';
import { AudioSettings } from '../../types';
import { createStereoPitchShifter, PitchShifterController } from '../../utils/pitchShifter';
import { EQ_BANDS } from './constants';

export function useAudioGraph(
  decksRef: React.MutableRefObject<[HTMLAudioElement, HTMLAudioElement] | null>,
  activeDeckIdxRef: React.MutableRefObject<0 | 1>,
  settings: AudioSettings,
  settingsRef: React.MutableRefObject<AudioSettings>
) {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const preampGainRef = useRef<GainNode | null>(null);
  const monoMixRef = useRef<GainNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const deckGainNodesRef = useRef<[GainNode, GainNode] | null>(null);
  const pitchShifterRef = useRef<PitchShifterController | null>(null);

  const getActiveAudio = useCallback(() => {
    return decksRef.current ? decksRef.current[activeDeckIdxRef.current] : null;
  }, [activeDeckIdxRef, decksRef]);

  const ensureAudioGraph = useCallback(() => {
    if (!decksRef.current) return;
    if (audioCtxRef.current) {
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return;
    }
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const [d0, d1] = decksRef.current;
      const s0 = ctx.createMediaElementSource(d0);
      const s1 = ctx.createMediaElementSource(d1);
      const g0 = ctx.createGain();
      const g1 = ctx.createGain();
      g0.gain.value = 1;
      g1.gain.value = 1;

      const filters = EQ_BANDS.map((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.0;
        f.gain.value = settingsRef.current.eqGains[idx] ?? 0;
        return f;
      });

      const initialPitch = settingsRef.current.linkPitchTempo
        ? 0
        : settingsRef.current.pitchSemitones ?? 0;
      const pitchShifter = createStereoPitchShifter(ctx, initialPitch);

      s0.connect(g0);
      s1.connect(g1);
      g0.connect(pitchShifter.node);
      g1.connect(pitchShifter.node);
      pitchShifter.node.connect(filters[0]);
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }
      const preamp = ctx.createGain();
      const normDb =
        settingsRef.current.normalizeVolume === 'quiet'
          ? -4
          : settingsRef.current.normalizeVolume === 'loud'
          ? 3.5
          : 0;
      preamp.gain.value = Math.pow(10, ((settingsRef.current.preampDb ?? 0) + normDb) / 20);
      const monoMix = ctx.createGain();
      monoMix.channelInterpretation = 'speakers';
      if (settingsRef.current.monoAudio) {
        monoMix.channelCount = 1;
        monoMix.channelCountMode = 'explicit';
      } else {
        monoMix.channelCount = 2;
        monoMix.channelCountMode = 'max';
      }
      const panner = ctx.createStereoPanner();
      panner.pan.value = settingsRef.current.audioBalance ?? 0;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      filters[filters.length - 1].connect(preamp);
      preamp.connect(monoMix);
      monoMix.connect(panner);
      panner.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      eqFiltersRef.current = filters;
      preampGainRef.current = preamp;
      monoMixRef.current = monoMix;
      pannerRef.current = panner;
      analyserRef.current = analyser;
      deckGainNodesRef.current = [g0, g1];
      pitchShifterRef.current = pitchShifter;
    } catch {
      // Safe fallback: direct HTMLAudioElement playback without EQ
    }
  }, [decksRef, settingsRef]);

  const getFrequencyData = useCallback((target: Uint8Array<ArrayBuffer>) => {
    const node = analyserRef.current;
    if (!node) return false;
    try {
      node.getByteFrequencyData(target);
      return true;
    } catch {
      return false;
    }
  }, []);

  const getWaveformData = useCallback((target: Uint8Array<ArrayBuffer>) => {
    const node = analyserRef.current;
    if (!node) return false;
    try {
      node.getByteTimeDomainData(target);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    eqFiltersRef.current.forEach((node, idx) => {
      node.gain.value = settings.eqGains[idx] ?? 0;
    });
  }, [settings.eqGains]);

  useEffect(() => {
    if (preampGainRef.current && audioCtxRef.current) {
      const normDb =
        settings.normalizeVolume === 'quiet'
          ? -4
          : settings.normalizeVolume === 'loud'
          ? 3.5
          : 0;
      const db = (settings.preampDb ?? 0) + normDb;
      preampGainRef.current.gain.setValueAtTime(
        Math.pow(10, db / 20),
        audioCtxRef.current.currentTime
      );
    }
  }, [settings.preampDb, settings.normalizeVolume]);

  useEffect(() => {
    if (pannerRef.current && audioCtxRef.current) {
      pannerRef.current.pan.setValueAtTime(
        settings.audioBalance ?? 0,
        audioCtxRef.current.currentTime
      );
    }
  }, [settings.audioBalance]);

  useEffect(() => {
    if (monoMixRef.current) {
      if (settings.monoAudio) {
        monoMixRef.current.channelCount = 1;
        monoMixRef.current.channelCountMode = 'explicit';
      } else {
        monoMixRef.current.channelCount = 2;
        monoMixRef.current.channelCountMode = 'max';
      }
    }
  }, [settings.monoAudio]);

  return {
    audioCtxRef,
    deckGainNodesRef,
    pitchShifterRef,
    getActiveAudio,
    ensureAudioGraph,
    getFrequencyData,
    getWaveformData,
  };
}
