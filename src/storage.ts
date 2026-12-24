export interface Best { minerals: number; chain: number; depth: number }

export function readSetting(key: string): string | null {
  try { return localStorage.getItem(`chain-drill:${key}`); } catch { return null; }
}
export function saveSetting(key: string, value: string): void {
  try { localStorage.setItem(`chain-drill:${key}`, value); } catch { /* Storage is optional. */ }
}
export function readBest(seed: number): Best {
  const fallback = { minerals: 0, chain: 0, depth: 0 };
  try {
    const value: unknown = JSON.parse(readSetting(`best:${seed}`) ?? 'null');
    if (value && typeof value === 'object' && 'minerals' in value && 'chain' in value && 'depth' in value &&
      typeof value.minerals === 'number' && Number.isFinite(value.minerals) && value.minerals >= 0 &&
      typeof value.chain === 'number' && Number.isFinite(value.chain) && value.chain >= 0 &&
      typeof value.depth === 'number' && Number.isFinite(value.depth) && value.depth >= 0) {
      return { minerals: value.minerals, chain: value.chain, depth: value.depth };
    }
  } catch { /* Ignore corrupt saves. */ }
  return fallback;
}
