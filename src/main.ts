import Phaser from 'phaser';
import { duration, GameEngine, maxErrors } from './core/GameEngine';
import { parseChallenge, rulesVersion, seededRandom } from './core/Seed';
import { type PlayStyle } from './core/PlayStyle';
import {
  bestScore,
  controlBest,
  exportRuns,
  isOnboardingDone,
  markOnboardingDone,
  memoryBest,
  saveBest,
  saveRun,
  saveSettings,
  searchBest,
  setNickname,
  settings,
  timingBest,
  type RunRecord,
} from './storage/WebStorage';
import { playFeedback, prepareAudio } from './platforms/web/feedback';
import { exportAndroid, isAndroidApp, prepareAndroidScore, shareAndroid } from './platforms/android';
import { initPlayGames, isPlayGamesAvailable, openPlayGamesLeaderboards, submitPlayGamesScore } from './platforms/playGames';
import { reportResultRank, setupLeaderboardModal, type LeaderboardGameId } from './platforms/webLeaderboard';
import { scoreImage } from './platforms/scoreImage';
import { secondsText, setupTrials } from './trials';
import { setupMemory } from './memory';
import { setupControls } from './controls';
import { applyTheme, getTheme, isThemeId, type ThemeId } from './theme';
import { applyTranslations, getLang, isLang, numberLocale, setCurrentLang, t, type Lang } from './i18n';
import './style.css';

const byId = (id: string) => document.getElementById(id)!;
const intro = byId('intro');
const menu = byId('game-menu');
const play = byId('play');
const results = byId('results');
const meter = byId('meter');
const feedback = byId('feedback');
const shareStatus = byId('share-status');
const settingsBackdrop = byId('settings-backdrop');
const openSettingsBtn = byId('open-settings') as HTMLButtonElement;
const openLeaderboardBtn = byId('open-leaderboard') as HTMLButtonElement;
const headerExitBtn = byId('header-exit') as HTMLButtonElement;
const errorDots = Array.from(document.querySelectorAll<HTMLSpanElement>('#error-dots span'));
const colorByHex: Record<string, string> = {
  '#ff777e': 'red',
  '#7bb4ff': 'blue',
  '#7ce0b0': 'green',
  '#f5d76d': 'yellow',
};

let challenge = parseChallenge(location.search);
let selectedStyle: PlayStyle = 'physical';
const styleChoices = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="style"]'));
const themeChoices = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="theme"]'));
const langChoices = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="lang"], input[name="welcome-lang"]'));
const profile = matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop';

const version = document.querySelector('.brand .version')!.textContent!.slice(1);
const choices = Array.from({ length: 4 }, (_, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  let pressed: { game: GameEngine; question: GameEngine['question']; step: number; pointer: number } | undefined;
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !session) return;
    pressed = { game: session, question: session.question, step: session.sequenceProgress, pointer: event.pointerId };
  });
  button.addEventListener('pointercancel', event => {
    if (pressed?.pointer === event.pointerId) pressed = undefined;
  });
  button.addEventListener('keydown', event => {
    if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
  });
  button.addEventListener('click', event => {
    if (event.detail === 0) {
      answer(index);
      return;
    }
    if (!pressed || pressed.game !== session || pressed.question !== session.question ||
      pressed.step !== session.sequenceProgress ||
      ('pointerId' in event && event.pointerId !== pressed.pointer)) return;
    pressed = undefined;
    answer(index);
  });
  byId('choices').append(button);
  return button;
});

let session: GameEngine | undefined;
let run: RunRecord | undefined;
let feedbackUntil = 0;
let meterFraction = 1;
let isInSecondaryPlay = false;
let lastFocusedBeforeModal: HTMLElement | null = null;
let feedbackFlashTimer: number | undefined;

function styleLabel(style: PlayStyle) {
  return style === 'hybrid' ? t('np.style.hybrid') : t('np.style.physical');
}

function themeLabel(themeId: ThemeId) {
  return t(`theme.${themeId}.name`);
}

function setPlayingChrome(playing: boolean) {
  openSettingsBtn.hidden = playing;
  openLeaderboardBtn.hidden = playing;
  headerExitBtn.hidden = !playing;
}

function updateHubStats() {
  const loc = numberLocale();
  const npBest = Math.max(
    bestScore(profile, 'normal', 'physical'),
    bestScore(profile, 'normal', 'hybrid'),
  );
  const memBest = Math.max(memoryBest(3), memoryBest(5));
  byId('hub-best-np').textContent = npBest.toLocaleString(loc);
  byId('hub-best-memory').textContent = String(memBest);
  byId('hub-best-timing').textContent = String(timingBest());
  const search = searchBest(25);
  byId('hub-best-search').textContent = search === undefined ? '—' : secondsText(search);
  byId('hub-best-echo').textContent = String(controlBest('echo'));
  byId('hub-best-gravity').textContent = controlBest('gravity').toLocaleString(loc);
  byId('hub-best-bounce').textContent = controlBest('bounce').toLocaleString(loc);
}

function setTheme(themeId: ThemeId, persist = true) {
  settings.theme = themeId;
  const active = applyTheme(themeId);
  byId('current-theme-label').textContent = themeLabel(active.id);
  for (const input of themeChoices) {
    input.checked = input.value === active.id;
  }
  if (persist) saveSettings();
}

function setLanguage(lang: Lang, persist = true) {
  settings.lang = lang;
  setCurrentLang(lang);
  applyTranslations();
  byId('current-theme-label').textContent = themeLabel(settings.theme);
  for (const input of langChoices) {
    input.checked = input.value === lang;
  }
  refreshIntro();
  updateHubStats();
  leaderboardModal.refreshTabLabels();
  if (persist) saveSettings();
}

function openSettings() {
  if (session || isInSecondaryPlay) return;
  lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  settingsBackdrop.hidden = false;
  byId('close-settings').focus();
}

function closeSettings() {
  if (settingsBackdrop.hidden) return;
  settingsBackdrop.hidden = true;
  lastFocusedBeforeModal?.focus();
}

function showQuestion(game: GameEngine) {
  byId('prompt').textContent = game.question.prompt;
  game.question.choices.forEach((choice, index) => {
    const button = choices[index];
    button.textContent = choice.label;
    button.style.setProperty('--choice', choice.hex);
    button.style.setProperty('--choice-size', String(choice.size ?? 1));
    button.dataset.color = colorByHex[choice.hex] ?? '';
    button.classList.toggle('moving', choice.moving === true);
    if (choice.moving) button.setAttribute('aria-label', t('np.movingAria', { label: choice.label }));
    else button.removeAttribute('aria-label');
  });
}

function showJudgment(correct: boolean, now: number) {
  playFeedback(correct);
  feedbackUntil = now + 650;
  feedback.textContent = correct ? t('np.correctFeedback') : t('np.wrongFeedback');
  feedback.dataset.correct = String(correct);

  play.classList.remove('is-wrong', 'is-correct');
  void play.offsetWidth;
  play.classList.add(correct ? 'is-correct' : 'is-wrong');
  window.clearTimeout(feedbackFlashTimer);
  feedbackFlashTimer = window.setTimeout(() => {
    play.classList.remove('is-wrong', 'is-correct');
  }, 300);
}

function start() {
  prepareAudio();
  const now = performance.now();
  const seed = challenge?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
  const mode = challenge ? 'challenge' : 'normal';
  const style = challenge?.style ?? selectedStyle;
  session = new GameEngine(now, seededRandom(seed), mode === 'challenge', style, getLang());
  run = {
    startedAt: new Date().toISOString(), seed, rules: rulesVersion, version, mode, style, profile,
    score: 0, correct: 0, errors: 0, reason: 'time', questions: [],
  };
  shareStatus.textContent = '';
  feedbackUntil = now;
  play.classList.remove('is-wrong', 'is-correct', 'is-urgent');
  intro.hidden = true;
  results.hidden = true;
  play.hidden = false;
  setPlayingChrome(true);
  showQuestion(session);
  update(now);
  choices[0].focus();
}

function abortPlayToMenu() {
  session = undefined;
  run = undefined;
  play.hidden = true;
  play.classList.remove('is-wrong', 'is-correct', 'is-urgent');
  setPlayingChrome(false);
  openMenu();
}

function recordQuestion(rule: string, elapsedMs: number, result: RunRecord['questions'][number]['result']) {
  run?.questions.push({ rule, elapsedMs: Math.round(elapsedMs), result });
}

function answer(index: number) {
  const now = performance.now();
  if (!session) return;
  const question = session.question;
  const responseTime = session.questionElapsed(now);
  const outcome = session.answer(index, now);
  if (outcome === 'partial') {
    feedbackUntil = Infinity;
    feedback.textContent = t('np.seqInput', {
      done: session.sequenceProgress,
      total: session.question.answers.length,
    });
    feedback.dataset.correct = 'true';
  } else if (outcome !== null) {
    recordQuestion(question.rule, responseTime, outcome ? 'correct' : 'wrong');
    showJudgment(outcome, now);
    if (!session.ended) showQuestion(session);
  }
  update(now, typeof outcome === 'boolean');
}

function update(now: number, answered = false) {
  if (!session) return;
  const rule = session.question.rule;
  const questionElapsed = session.questionElapsed(now);
  session.tick(now);
  const remaining = session.remaining(now);
  meterFraction = remaining / duration;
  byId('time').textContent = (Math.ceil(remaining / 10) / 100).toFixed(2);
  byId('score').textContent = String(session.score);
  byId('combo').textContent = String(session.combo);
  byId('errors').textContent = `${session.errors} / ${maxErrors}`;
  errorDots.forEach((dot, idx) => dot.classList.toggle('used', idx < session!.errors));
  play.classList.toggle('is-urgent', meterFraction <= 1 / 6);
  if (now >= feedbackUntil && feedback.textContent) feedback.textContent = '';
  if (!session.ended) return;

  if (run) {
    if (!answered && session.ended === 'time') {
      recordQuestion(rule, questionElapsed, 'unanswered');
    }
    Object.assign(run, { score: session.score, correct: session.correct, errors: session.errors, reason: session.ended });
    byId('final-style').textContent = styleLabel(run.style ?? 'hybrid');
    byId('final-best').textContent = String(saveBest(run));
    saveRun(run);
    void submitPlayGamesScore('neverPress', run.score);
    reportResultRank('np-rank', 'neverPress', run.score);
  }
  byId('reason').textContent = session.ended === 'errors' ? t('np.reasonErrors') : t('np.reasonTime');
  byId('final-score').textContent = String(session.score);
  byId('final-correct').textContent = String(session.correct);
  byId('final-errors').textContent = String(session.errors);
  session = undefined;
  play.hidden = true;
  results.hidden = false;
  setPlayingChrome(false);
  updateHubStats();
  byId('retry').focus();
}

function openNeverPress() {
  menu.hidden = true;
  intro.hidden = false;
  setPlayingChrome(false);
  refreshIntro();
  byId('start').focus();
}

function openMenu() {
  intro.hidden = true;
  play.hidden = true;
  results.hidden = true;
  menu.hidden = false;
  setPlayingChrome(false);
  updateHubStats();
  byId('select-never-press').focus();
}

byId('start').addEventListener('click', start);
byId('retry').addEventListener('click', start);
byId('select-never-press').addEventListener('click', openNeverPress);
byId('intro-menu').addEventListener('click', openMenu);

function setSecondaryPlay(playing: boolean) {
  isInSecondaryPlay = playing;
  setPlayingChrome(playing);
}
const memoryController = setupMemory(menu, openMenu, setSecondaryPlay);
const trials = setupTrials(menu, openMenu, setSecondaryPlay);
const controls = setupControls(menu, openMenu, setSecondaryPlay);

function returnToMenu() {
  if (session) {
    abortPlayToMenu();
    return;
  }
  if (controls.opened) {
    controls.leave();
    return;
  }
  for (const trial of [trials.timing, trials.search]) {
    if (trial.opened) {
      trial.leave();
      return;
    }
  }
  if (isInSecondaryPlay || !byId('memory-intro').hidden || !byId('memory-results').hidden) {
    memoryController.leave();
    return;
  }
  if (menu.hidden) openMenu();
}

byId('brand-home').addEventListener('click', returnToMenu);
headerExitBtn.addEventListener('click', returnToMenu);

byId('home').addEventListener('click', () => {
  if (challenge) {
    results.hidden = true;
    openNeverPress();
  } else openMenu();
});

const leaderboardModal = setupLeaderboardModal((game: LeaderboardGameId) => {
  if (game === 'neverPress') {
    return Math.max(bestScore(profile, 'normal', 'physical'), bestScore(profile, 'normal', 'hybrid'));
  }
  if (game === 'memory') return Math.max(memoryBest(3), memoryBest(5));
  if (game === 'timing') return timingBest();
  if (game === 'search') return searchBest(25);
  return controlBest(game);
});

openLeaderboardBtn.addEventListener('click', () => {
  if (session || isInSecondaryPlay) return;
  leaderboardModal.open();
});
openSettingsBtn.addEventListener('click', openSettings);
byId('hub-theme-shortcut').addEventListener('click', openSettings);
byId('close-settings').addEventListener('click', closeSettings);
settingsBackdrop.addEventListener('click', event => {
  if (event.target === settingsBackdrop) closeSettings();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !settingsBackdrop.hidden) closeSettings();
});

for (const input of themeChoices) {
  input.addEventListener('change', () => {
    if (isThemeId(input.value)) setTheme(input.value);
  });
}

for (const input of langChoices) {
  input.addEventListener('change', () => {
    if (isLang(input.value)) setLanguage(input.value);
  });
}

function refreshIntro() {
  const mode = challenge ? 'challenge' : 'normal';
  const style = challenge?.style ?? selectedStyle;
  const requestedChallenge = new URLSearchParams(location.search).has('seed');
  byId('mode').textContent = challenge
    ? t('np.challengeMode', { style: styleLabel(style) })
    : requestedChallenge ? t('np.challengeInvalid') : '';
  byId('play-style').hidden = challenge !== null;
  byId('best').textContent = String(bestScore(profile, mode, style));
  byId('normal-mode').hidden = mode === 'normal';
}

for (const input of styleChoices) {
  input.addEventListener('change', () => {
    selectedStyle = input.value === 'hybrid' ? 'hybrid' : 'physical';
    refreshIntro();
  });
}

byId('normal-mode').addEventListener('click', () => {
  const url = new URL(location.href);
  url.searchParams.delete('seed');
  url.searchParams.delete('rules');
  url.searchParams.delete('style');
  history.replaceState(null, '', url);
  challenge = null;
  refreshIntro();
});

setTheme(settings.theme, false);
setLanguage(settings.lang, false);

const welcomeBackdrop = byId('welcome-backdrop');
const welcomeForm = byId('welcome-form') as HTMLFormElement;
const welcomeInput = byId('welcome-input') as HTMLInputElement;
const welcomeError = byId('welcome-error');

function closeWelcome() {
  welcomeBackdrop.hidden = true;
  byId('select-never-press').focus();
}

welcomeForm.addEventListener('submit', event => {
  event.preventDefault();
  const raw = welcomeInput.value.trim();
  if (raw.length > 0) {
    const saved = setNickname(raw);
    if (!saved) {
      welcomeError.textContent = t('lb.nicknameErr');
      welcomeInput.focus();
      return;
    }
  } else {
    markOnboardingDone();
  }
  saveSettings();
  closeWelcome();
});

byId('welcome-skip').addEventListener('click', () => {
  markOnboardingDone();
  saveSettings();
  closeWelcome();
});

if (!isOnboardingDone() && !new URLSearchParams(location.search).has('seed')) {
  welcomeBackdrop.hidden = false;
}

if (isPlayGamesAvailable()) {
  byId('gpgs-section').hidden = false;
  byId('open-leaderboards').addEventListener('click', () => void openPlayGamesLeaderboards());
  void initPlayGames();
}
if (import.meta.env.PROD && !isAndroidApp && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
if (new URLSearchParams(location.search).has('seed')) openNeverPress();

for (const key of ['sound', 'vibration', 'reducedMotion'] as const) {
  const input = byId(key) as HTMLInputElement;
  input.checked = settings[key];
  input.addEventListener('change', () => {
    settings[key] = input.checked;
    saveSettings();
    document.documentElement.classList.toggle('reduce-motion', settings.reducedMotion);
  });
}
document.documentElement.classList.toggle('reduce-motion', settings.reducedMotion);

for (const format of ['json', 'csv'] as const) {
  const button = byId(`export-${format}`);
  button.addEventListener('click', async () => {
    const filename = `never-press-results.${format}`;
    const data = (format === 'csv' ? '\ufeff' : '') + exportRuns(format);
    if (isAndroidApp) {
      const status = byId('export-status');
      status.hidden = true;
      try {
        await exportAndroid(filename, data);
      } catch (error) {
        if (error instanceof Error && /cancel/i.test(error.message)) return;
        status.textContent = t('settings.exportFail');
        status.hidden = false;
      }
      return;
    }
    const blob = new Blob([data], {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  });
}

async function shareScoreImage() {
  if (!run) return;
  const button = byId('share') as HTMLButtonElement;
  button.disabled = true;
  shareStatus.textContent = '';
  try {
    const filename = `never-press-score-${Date.now()}.png`;
    const data = scoreImage(run.score, byId('final-best').textContent ?? '0', run.correct, run.errors, settings.theme);
    if (isAndroidApp) {
      const { uri, saved } = await prepareAndroidScore(filename, data);
      shareStatus.textContent = saved ? t('np.shareSaved') : t('np.shareSaveFail');
      await shareAndroid(`NEVER PRESS · ${run.score}`, undefined, [uri]);
    } else {
      const file = new File([Uint8Array.from(atob(data), character => character.charCodeAt(0))], filename, { type: 'image/png' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
      shareStatus.textContent = t('np.shareDownloaded');
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'NEVER PRESS', files: [file] });
      }
    }
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || /cancel/i.test(error.message))) return;
    shareStatus.textContent = shareStatus.textContent
      ? `${shareStatus.textContent} ${t('np.shareMenuFail')}`
      : t('np.shareImageFail');
  } finally {
    button.disabled = false;
  }
}

byId('share').addEventListener('click', () => void shareScoreImage());
document.addEventListener('visibilitychange', () => update(performance.now()));

class TimeMeter extends Phaser.Scene {
  private bar!: Phaser.GameObjects.Graphics;

  create() {
    this.bar = this.add.graphics();
  }

  update() {
    update(performance.now());
    if (!session) return;
    const { meter: meterColors } = getTheme(settings.theme);
    this.bar.clear();
    this.bar.fillStyle(meterColors.track).fillRect(0, 0, 600, 8);
    this.bar.fillStyle(meterFraction <= 1 / 6 ? meterColors.danger : meterColors.fill)
      .fillRect(0, 0, 600 * meterFraction, 8);
  }
}

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: meter,
  transparent: true,
  width: 600,
  height: 8,
  audio: { noAudio: true },
  scene: TimeMeter,
});
