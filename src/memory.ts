import { MemoryGame, type GridSize } from './core/MemoryGame';
import { playFeedback, prepareAudio } from './platforms/web/feedback';
import { submitPlayGamesScore } from './platforms/playGames';
import { reportResultRank } from './platforms/webLeaderboard';
import { memoryBest } from './storage/WebStorage';
import { t } from './i18n';

const flashMs = 440;
const gapMs = 180;
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export function setupMemory(
  menu: HTMLElement,
  openMenu: () => void,
  onPlayStateChange?: (playing: boolean) => void,
) {
  const get = (id: string) => document.getElementById(id)!;
  const intro = get('memory-intro');
  const play = get('memory-play');
  const results = get('memory-results');
  const status = get('memory-status');
  const phaseBadge = get('memory-phase-badge');
  const dots = get('memory-dots');
  const board = get('memory-board');
  const progress = get('memory-progress');
  let size: GridSize = 3;
  let game: MemoryGame | undefined;
  let playback = 0;
  let cells: HTMLButtonElement[] = [];

  function setPhase(phase: 'showing' | 'input' | 'complete') {
    phaseBadge.dataset.phase = phase;
    phaseBadge.textContent = phase === 'showing' ? t('mem.phaseShow') : phase === 'input' ? t('mem.phaseInput') : t('mem.phaseDone');
  }

  function renderDots(total: number, completed: number, activeIndex = -1) {
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < total; index++) {
      const dot = document.createElement('span');
      dot.className = 'memory-dot';
      if (index < completed) dot.classList.add('done');
      if (index === activeIndex) dot.classList.add('active');
      fragment.append(dot);
    }
    dots.replaceChildren(fragment);
  }

  function showIntro() {
    menu.hidden = true;
    results.hidden = true;
    intro.hidden = false;
    onPlayStateChange?.(false);
    get('memory-best').textContent = String(memoryBest(size));
    get('memory-start').focus();
  }

  function leave() {
    playback++;
    game = undefined;
    intro.hidden = true;
    play.hidden = true;
    results.hidden = true;
    onPlayStateChange?.(false);
    openMenu();
    get('select-memory').focus();
  }

  function progressText(active: MemoryGame) {
    return active.phase === 'showing'
      ? t('mem.seqCount', { n: active.sequence.length })
      : `${active.progress} / ${active.sequence.length}`;
  }

  function showMistake(active: MemoryGame, selected: number) {
    const review = get('memory-review-board');
    const expected = active.sequence[active.progress];
    const position = (index: number) => `${Math.floor(index / active.size) + 1}-${index % active.size + 1}`;
    get('memory-missed-step').textContent = t('mem.missedStep', { n: active.progress + 1 });
    review.style.setProperty('--memory-size', String(active.size));
    review.setAttribute('aria-label', `${t('mem.wrongCell')} ${position(selected)}, ${t('mem.rightCell')} ${position(expected)}`);
    review.replaceChildren(...cells.map((_, index) => {
      const tile = document.createElement('span');
      tile.setAttribute('aria-hidden', 'true');
      if (index === selected) {
        tile.dataset.mark = 'wrong';
        tile.textContent = '×';
      } else if (index === expected) {
        tile.dataset.mark = 'right';
        tile.textContent = '✓';
      }
      return tile;
    }));
  }

  async function showRound(active: MemoryGame) {
    const current = ++playback;
    const visible = () => current === playback && !document.hidden;
    setPhase('showing');
    status.textContent = t('mem.watch');
    progress.textContent = progressText(active);
    renderDots(active.sequence.length, 0);
    status.focus();
    cells.forEach(cell => {
      cell.disabled = true;
      cell.classList.remove('lit', 'hit', 'miss');
    });
    await pause(360);
    if (!visible()) return;
    for (let step = 0; step < active.sequence.length; step++) {
      const index = active.sequence[step];
      const cell = cells[index];
      renderDots(active.sequence.length, step, step);
      cell.classList.add('lit');
      await pause(flashMs);
      if (!visible()) return;
      cell.classList.remove('lit');
      await pause(gapMs);
      if (!visible()) return;
    }
    active.allowInput();
    setPhase('input');
    status.textContent = t('mem.repeat');
    progress.textContent = progressText(active);
    renderDots(active.sequence.length, 0);
    cells.forEach(cell => { cell.disabled = false; });
    cells[0].focus({ preventScroll: true });
  }

  function press(active: MemoryGame, index: number) {
    if (active !== game) return;
    const judgment = active.press(index);
    if (!judgment) return;
    const cell = cells[index];
    progress.textContent = progressText(active);

    if (judgment === 'correct') {
      cell.classList.add('hit');
      setTimeout(() => cell.classList.remove('hit'), 180);
      renderDots(active.sequence.length, active.progress);
      return;
    }

    if (judgment === 'failed') {
      playFeedback(false);
      cell.classList.add('miss');
      cells[active.sequence[active.progress]].classList.add('lit');
      cells.forEach(item => { item.disabled = true; });
      const current = ++playback;
      setTimeout(() => {
        if (current !== playback) return;
        showMistake(active, index);
        get('memory-record').textContent = `${active.record}${t('unit.cells')}`;
        get('memory-final-best').textContent = `${memoryBest(size, active.record)}${t('unit.cells')}`;
        if (active.record > 0) {
          void submitPlayGamesScore('memory', active.record);
        }
        reportResultRank('memory-rank', 'memory', active.record);
        play.hidden = true;
        results.hidden = false;
        onPlayStateChange?.(false);
        get('memory-retry').focus();
      }, 280);
      return;
    }

    if (judgment === 'complete') {
      playFeedback(true);
      memoryBest(size, active.record);
      setPhase('complete');
      status.textContent = t('mem.clear');
      renderDots(active.sequence.length, active.sequence.length);
      cell.classList.add('hit');
      cells.forEach(item => { item.disabled = true; });
      const current = ++playback;
      setTimeout(() => {
        if (current !== playback) return;
        active.nextRound();
        void showRound(active);
      }, 550);
    }
  }

  function start() {
    prepareAudio();
    const active = new MemoryGame(size);
    game = active;
    board.style.setProperty('--memory-size', String(size));
    board.dataset.size = String(size);
    cells = Array.from({ length: size ** 2 }, (_, index) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'memory-cell';
      cell.setAttribute('aria-label', `${Math.floor(index / size) + 1}행 ${index % size + 1}열`);
      cell.addEventListener('keydown', event => {
        if (event.repeat && (event.key === ' ' || event.key === 'Enter')) event.preventDefault();
      });
      cell.addEventListener('click', () => press(active, index));
      return cell;
    });
    board.replaceChildren(...cells);
    intro.hidden = true;
    results.hidden = true;
    play.hidden = false;
    onPlayStateChange?.(true);
    void showRound(active);
  }

  get('select-memory').addEventListener('click', showIntro);
  get('memory-back').addEventListener('click', showIntro);
  get('memory-start').addEventListener('click', start);
  get('memory-retry').addEventListener('click', start);
  for (const id of ['memory-home', 'memory-results-home']) {
    get(id).addEventListener('click', leave);
  }
  document.querySelectorAll<HTMLInputElement>('input[name="memory-grid"]').forEach(input => {
    input.addEventListener('change', () => {
      size = input.value === '5' ? 5 : 3;
      get('memory-best').textContent = String(memoryBest(size));
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (game?.phase !== 'showing') return;
    if (document.hidden) {
      playback++;
      cells.forEach(cell => cell.classList.remove('lit'));
    } else {
      void showRound(game);
    }
  });

  return { leave };
}
