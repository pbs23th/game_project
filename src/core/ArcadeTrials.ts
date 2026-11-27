export function timingSettings(streak: number) {
  const narrowingRounds = 4;
  return {
    halfZone: (21 - Math.min(streak, narrowingRounds) * 1.5) / 200,
    travelMs: Math.max(720, 1_450 - Math.max(0, streak - narrowingRounds) * 95),
  };
}

export function timingSample(elapsed: number, streak: number) {
  const { halfZone, travelMs } = timingSettings(streak);
  const phase = (Math.max(0, elapsed) / travelMs) % 2;
  const towardRight = phase < 1;
  const position = towardRight ? phase : 2 - phase;
  const errorMs = Math.round((position - 0.5) * travelMs * (towardRight ? 1 : -1));
  return { position, errorMs, hit: Math.abs(position - 0.5) <= halfZone + Number.EPSILON };
}

export const searchCount = 25;
export const searchTargets = [25, 50, 100] as const;
export type SearchTarget = (typeof searchTargets)[number];

export function searchBoard(random = Math.random) {
  const numbers = Array.from({ length: searchCount }, (_, index) => index + 1);
  for (let index = numbers.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [numbers[index], numbers[swap]] = [numbers[swap], numbers[index]];
  }
  return numbers;
}
