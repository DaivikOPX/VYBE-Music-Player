import { describe, expect, it } from 'vitest';
import { extractFileName, extractFolderName, fuzzyScore } from './searchUtils';
import type { Track } from '../types';

const makeTrack = (sourceKey?: string): Track => ({
  id: 't1',
  title: 'Fallback Title',
  artist: 'Artist',
  artistId: 'art-1',
  album: 'Album',
  duration: 180,
  coverUrl: '',
  audioUrl: '',
  plays: '0',
  dateAdded: '2026-01-01',
  accentColor: '#1ed760',
  category: 'Music',
  sourceKey,
});

describe('searchUtils', () => {
  it('extracts file name from Windows/Unix paths and browser keys', () => {
    expect(extractFileName(makeTrack('C:\\Music\\Rock\\song.mp3'))).toBe('song.mp3');
    expect(extractFileName(makeTrack('/home/user/Music/track.flac'))).toBe('track.flac');
    expect(extractFileName(makeTrack('demo.wav::12345'))).toBe('demo.wav');
    expect(extractFileName(makeTrack(undefined))).toBe('Fallback Title');
  });

  it('extracts parent folder name', () => {
    expect(extractFolderName(makeTrack('C:\\Music\\Rock\\song.mp3'))).toBe('Rock');
    expect(extractFolderName(makeTrack('demo.wav::12345'))).toBe('');
  });

  it('scores prefix, substring, and subsequence matches', () => {
    expect(fuzzyScore('mid', 'Midnight City')).toBe(100);
    expect(fuzzyScore('city', 'Midnight City')).toBeGreaterThan(50);
    expect(fuzzyScore('mddl', 'Middle')).toBeGreaterThan(0);
    expect(fuzzyScore('zzzzz', 'Midnight City')).toBe(0);
  });
});
