import type { PlayStyle } from '../core/PlayStyle';
import type { GridSize } from '../core/MemoryGame';
import type { SearchTarget } from '../core/ArcadeTrials';
import { defaultTheme, isThemeId, type ThemeId } from '../theme';
import { detectBrowserLang, isLang, t, type Lang } from '../i18n';

export type Settings = {
  sound: boolean;
  vibration: boolean;
  reducedMotion: boolean;
  theme: ThemeId;
  lang: Lang;
};
export type InputProfile = 'touch' | 'desktop';
export type Mode = 'normal' | 'challenge';

export interface RunRecord {
  startedAt: string;
  seed: number;
  version: string;
  rules: string;
  mode: Mode;
  style?: PlayStyle;
  profile: InputProfile;
  score: number;
  correct: number;
  errors: number;
  reason: 'time' | 'errors';
  playCount?: number;
  questions: { rule: string; result: 'correct' | 'wrong' | 'unanswered'; elapsedMs: number }[];
}

function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(`never-press:${key}`);
    return value === null ? fallback : JSON.parse(value) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(`never-press:${key}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const defaultSettings: Settings = {
  sound: true,
  vibration: false,
  reducedMotion: false,
  theme: defaultTheme,
  lang: detectBrowserLang(),
};
const storedSettings = read<Partial<Settings>>('settings', {});
export const settings: Settings = {
  sound: typeof storedSettings.sound === 'boolean' ? storedSettings.sound : defaultSettings.sound,
  vibration: typeof storedSettings.vibration === 'boolean' ? storedSettings.vibration : defaultSettings.vibration,
  reducedMotion: typeof storedSettings.reducedMotion === 'boolean' ? storedSettings.reducedMotion : defaultSettings.reducedMotion,
  theme: isThemeId(storedSettings.theme) ? storedSettings.theme : defaultSettings.theme,
  lang: isLang(storedSettings.lang) ? storedSettings.lang : defaultSettings.lang,
};
export const saveSettings = () => write('settings', settings);
const bestScores = new Map<string, number>();

export function timingBest(streak = 0) {
  const key = 'timing-best';
  const best = Math.max(bestScores.get(key) ?? 0, read(key, 0), streak);
  if (streak === best && streak > 0) {
    bestScores.set(key, best);
    write(key, best);
  }
  return best;
}

export function searchBest(target: SearchTarget, elapsed?: number) {
  const key = `search-best:${target}`;
  const legacy = target === 25 ? read('search-best', Infinity) : Infinity;
  const previous = Math.min(bestScores.get(key) ?? Infinity, read(key, legacy));
  if (elapsed === undefined || elapsed >= previous) return previous === Infinity ? undefined : previous;
  bestScores.set(key, elapsed);
  write(key, elapsed);
  return elapsed;
}

export function memoryBest(size: GridSize, record = 0) {
  const key = `memory-best:${size}`;
  const best = Math.max(bestScores.get(key) ?? 0, read(key, 0));
  if (record <= best) return best;
  bestScores.set(key, record);
  write(key, record);
  return record;
}

export type ControlGameId = 'echo' | 'gravity' | 'bounce';

export function controlBest(id: ControlGameId, record = 0) {
  const key = `control-best:${id}`;
  const best = Math.max(bestScores.get(key) ?? 0, read(key, 0));
  if (record <= best) return best;
  bestScores.set(key, record);
  write(key, record);
  return record;
}
export function bestScore(profile: InputProfile, mode: Mode, style: PlayStyle) {
  const legacyKey = `best:${profile}:${mode}`;
  const key = `${legacyKey}:${style}`;
  const previous = style === 'hybrid' ? read(legacyKey, 0) : 0;
  return Math.max(bestScores.get(key) ?? 0, read(key, previous));
}

export function saveBest(run: RunRecord) {
  const style = run.style ?? 'hybrid';
  const score = Math.max(bestScore(run.profile, run.mode, style), run.score);
  const key = `best:${run.profile}:${run.mode}:${style}`;
  bestScores.set(key, score);
  write(key, score);
  return score;
}

const runs: RunRecord[] = read('runs', []);
const tester = read('tester', cryptoId());
write('tester', tester);
let playCount = read('play-count', runs.length);

export function getPlayerId() {
  return tester;
}

export function hasNickname() {
  const saved = read<string>('nickname', '');
  return typeof saved === 'string' && saved.trim().length >= 2;
}

export function getNickname() {
  const saved = read<string>('nickname', '');
  if (typeof saved === 'string' && saved.trim().length >= 2) return saved.trim();
  return t('lb.defaultPlayer', { code: tester.slice(0, 4).toUpperCase() });
}

export function setNickname(raw: string) {
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);
  if (cleaned.length < 2) return null;
  write('nickname', cleaned);
  write('onboarding-done', true);
  return cleaned;
}

export function isOnboardingDone() {
  return read<boolean>('onboarding-done', false) === true;
}

export function markOnboardingDone() {
  write('onboarding-done', true);
}
export function saveRun(run: RunRecord) {
  playCount = Math.max(playCount, read('play-count', 0)) + 1;
  run.playCount = playCount;
  runs.push(run);
  if (runs.length > 100) runs.shift();
  write('play-count', playCount);
  write('runs', runs);
}

export function exportRuns(format: 'json' | 'csv') {
  write('tester', tester);
  if (format === 'json') return JSON.stringify({ tester, runs }, null, 2);

  const fields = ['tester', 'startedAt', 'seed', 'version', 'rules', 'mode', 'profile',
    'style', 'score', 'correct', 'errors', 'reason', 'playCount', 'question', 'rule', 'result', 'elapsedMs'];
  const rows = runs.flatMap(run => run.questions.map((question, index) => [
    tester, run.startedAt, run.seed, run.version, run.rules, run.mode, run.profile,
    run.style ?? 'hybrid', run.score, run.correct, run.errors, run.reason, run.playCount ?? '', index + 1,
    question.rule, question.result, question.elapsedMs,
  ]));
  return [fields, ...rows].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
}

function cryptoId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(2)), value => value.toString(16).padStart(8, '0')).join('');
}
