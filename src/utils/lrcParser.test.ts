import { describe, expect, it } from 'vitest';
import { parseLrcText } from './lrcParser';

describe('parseLrcText', () => {
  it('returns empty array for empty or whitespace input', () => {
    expect(parseLrcText('')).toEqual([]);
    expect(parseLrcText('   \n  ')).toEqual([]);
  });

  it('parses standard synced LRC timestamps and sorts them', () => {
    const raw = [
      '[01:05.50]Second line',
      '[00:12.34]First line',
      '[02:00.125]Third line',
    ].join('\n');

    const result = parseLrcText(raw);
    expect(result).toEqual([
      { time: 12.34, text: 'First line' },
      { time: 65.5, text: 'Second line' },
      { time: 120.125, text: 'Third line' },
    ]);
  });

  it('handles multiple timestamps on a single line', () => {
    const raw = '[00:10.00][00:45.00]Chorus line';
    const result = parseLrcText(raw);
    expect(result).toEqual([
      { time: 10, text: 'Chorus line' },
      { time: 45, text: 'Chorus line' },
    ]);
  });

  it('falls back to unsynced (-1) lines when no timestamps are present', () => {
    const raw = 'Line one\n\nLine two\n';
    expect(parseLrcText(raw)).toEqual([
      { time: -1, text: 'Line one' },
      { time: -1, text: 'Line two' },
    ]);
  });
});
