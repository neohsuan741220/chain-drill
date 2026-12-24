import { afterEach, expect, it, vi } from 'vitest';
import { readBest, readSetting, saveSetting } from '../src/storage';

afterEach(() => vi.unstubAllGlobals());

it('persists planet records and mute independently', () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  });
  saveSetting('muted', 'true');
  saveSetting('best:2048', JSON.stringify({ minerals: 480, chain: 7, depth: 100 }));
  expect(readSetting('muted')).toBe('true');
  expect(readBest(2048)).toEqual({ minerals: 480, chain: 7, depth: 100 });
  expect(readBest(2049)).toEqual({ minerals: 0, chain: 0, depth: 0 });
  saveSetting('best:2048', '{broken');
  expect(readBest(2048)).toEqual({ minerals: 0, chain: 0, depth: 0 });
  saveSetting('best:2048', '{"minerals":"480","chain":7,"depth":100}');
  expect(readBest(2048)).toEqual({ minerals: 0, chain: 0, depth: 0 });
});

it('keeps working when storage access is blocked', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => { throw new Error('Blocked'); },
    setItem: () => { throw new Error('Blocked'); },
  });
  expect(() => saveSetting('muted', 'true')).not.toThrow();
  expect(readSetting('muted')).toBeNull();
  expect(readBest(2048)).toEqual({ minerals: 0, chain: 0, depth: 0 });
});
