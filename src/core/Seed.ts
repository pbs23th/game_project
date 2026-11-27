export const rulesVersion = '6';

export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
  };
}

export function parseChallenge(search: string) {
  const params = new URLSearchParams(search);
  const seed = params.get('seed');
  if (seed === null || !/^\d{1,10}$/.test(seed) || Number(seed) > 0xffffffff ||
    params.get('rules') !== rulesVersion) return null;
  const style = params.get('style');
  if (style !== 'physical' && style !== 'hybrid') return null;
  return { seed: Number(seed), style } as const;
}
