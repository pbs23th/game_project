import { searchBoard, searchCount, searchTargets, timingSample, timingSettings, type SearchTarget } from './core/ArcadeTrials';
import { playFeedback, prepareAudio } from './platforms/web/feedback';
import { submitPlayGamesScore } from './platforms/playGames';
import { reportResultRank } from './platforms/webLeaderboard';
import { searchBest, timingBest } from './storage/WebStorage';
import { t } from './i18n';

const get = (id: string) => document.getElementById(id)!;
export const secondsText = (ms: number) => `${(ms / 1000).toFixed(2)}${t('unit.sec')}`;

export function setupTrials(menu: HTMLElement, openMenu: () => void, setPlaying: (playing: boolean) => void) {
  function setup(id: 'timing' | 'search', begin: () => void) {
    const intro = get(`${id}-intro`);
    const play = get(`${id}-play`);
    const results = get(`${id}-results`);
    let frameId = 0;
    let active = false;
    const show = (screen: HTMLElement) => {
      menu.hidden = true;
      [intro, play, results].forEach(element => { element.hidden = element !== screen; });
      setPlaying(screen === play);
    };
    const start = () => {
      prepareAudio();
      active = true;
      show(play);
      begin();
    };
    const stop = () => {
      cancelAnimationFrame(frameId);
      active = false;
    };
    get(`select-${id}`).addEventListener('click', () => {
      show(intro);
      get(`${id}-start`).focus();
    });
    for (const action of ['start', 'retry']) get(`${id}-${action}`).addEventListener('click', start);
    const leave = () => {
      stop();
      [intro, play, results].forEach(element => { element.hidden = true; });
      openMenu();
      get(`select-${id}`).focus();
    };
    for (const back of ['home', 'results-home']) {
      document.getElementById(`${id}-${back}`)?.addEventListener('click', leave);
    }
    return {
      get active() { return active; },
      get opened() { return !intro.hidden || !play.hidden || !results.hidden; },
      frame(callback: FrameRequestCallback) { frameId = requestAnimationFrame(callback); },
      finish() {
        stop();
        show(results);
        get(`${id}-retry`).focus();
      },
      leave,
    };
  }

  const tap = get('timing-tap') as HTMLButtonElement;
  const rail = get('timing-rail');
  const judge = get('timing-judge');
  const streakLabel = get('timing-streak');
  let streak = 0;
  let launchAt = 0;

  function drawTiming(now: number) {
    if (!timing.active) return;
    rail.style.setProperty('--needle', `${timingSample(now - launchAt, streak).position * 100}%`);
    timing.frame(drawTiming);
  }

  function resetTimingRound(now: number) {
    launchAt = now + 350;
    rail.style.setProperty('--zone', `${timingSettings(streak).halfZone * 200}%`);
    streakLabel.textContent = String(streak);
    rail.style.setProperty('--needle', '0%');
  }

  const timing = setup('timing', () => {
    streak = 0;
    judge.textContent = '';
    resetTimingRound(performance.now());
    tap.focus();
    timing.frame(drawTiming);
  });

  tap.addEventListener('keydown', event => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  });
  get('timing-area').addEventListener('click', () => {
    const now = performance.now();
    if (!timing.active || now < launchAt) return;
    const { hit, errorMs } = timingSample(now - launchAt, streak);
    const offset = errorMs === 0
      ? t('timing.center')
      : errorMs < 0
        ? t('timing.early', { ms: Math.abs(errorMs) })
        : t('timing.late', { ms: Math.abs(errorMs) });
    playFeedback(hit);
    if (hit) {
      streak++;
      timingBest(streak);
      judge.textContent = t('timing.hit', { offset });
      resetTimingRound(now);
    } else {
      get('timing-final-judge').textContent = offset;
      get('timing-final').textContent = `${streak}${t('unit.times')}`;
      get('timing-best').textContent = `${timingBest()}${t('unit.times')}`;
      if (streak > 0) {
        void submitPlayGamesScore('timing', streak);
      }
      reportResultRank('timing-rank', 'timing', streak);
      timing.finish();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (timing.active && !document.hidden) resetTimingRound(performance.now());
  });

  const board = get('search-board');
  const clock = get('search-clock');
  const nextLabel = get('search-next');
  let next = 1;
  let startedAt = 0;
  let target: SearchTarget = 25;

  function updateSearchBest() {
    const best = searchBest(target);
    get('search-intro-best').textContent = best === undefined ? '—' : secondsText(best);
  }
  get('select-search').addEventListener('click', updateSearchBest);
  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="search-target"]')) {
    input.addEventListener('change', () => {
      const selected = searchTargets.find(value => String(value) === input.value);
      if (selected !== undefined) target = selected;
      updateSearchBest();
    });
  }

  function drawSearch(now: number) {
    if (!search.active) return;
    clock.textContent = secondsText(Math.max(0, now - startedAt));
    search.frame(drawSearch);
  }

  const search = setup('search', () => {
    next = 1;
    nextLabel.textContent = '1';
    clock.textContent = secondsText(0);
    const limit = target;
    board.replaceChildren(...searchBoard().map(initial => {
      let number = initial;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'memory-cell search-cell';
      button.textContent = String(number);
      button.addEventListener('click', () => {
        if (!search.active || button.disabled) return;
        if (number !== next) {
          playFeedback(false);
          button.classList.add('miss');
          window.setTimeout(() => button.classList.remove('miss'), 240);
          return;
        }
        button.classList.remove('miss');
        number += searchCount;
        button.disabled = number > limit;
        button.textContent = button.disabled ? '' : String(number);
        next++;
        if (next <= limit) {
          nextLabel.textContent = String(next);
          return;
        }
        const elapsed = performance.now() - startedAt;
        get('search-result-title').textContent = t('search.doneTitle', { n: limit });
        get('search-final').textContent = secondsText(elapsed);
        get('search-best').textContent = secondsText(searchBest(limit, elapsed) ?? elapsed);
        if (limit === 25) {
          void submitPlayGamesScore('search', elapsed);
          reportResultRank('search-rank', 'search', elapsed);
        } else {
          reportResultRank('search-rank', 'search', 0);
        }
        playFeedback(true);
        search.finish();
      });
      return button;
    }));
    startedAt = performance.now();
    (board.firstElementChild as HTMLButtonElement).focus({ preventScroll: true });
    search.frame(drawSearch);
  });

  return { timing, search };
}
