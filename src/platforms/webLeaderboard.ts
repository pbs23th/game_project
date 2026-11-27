import { getNickname, getPlayerId, setNickname } from '../storage/WebStorage';
import { numberLocale, t, type TranslationKey } from '../i18n';

export type LeaderboardGameId =
  | 'neverPress'
  | 'memory'
  | 'timing'
  | 'search'
  | 'echo'
  | 'gravity'
  | 'bounce';

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  nickname: string;
  score: number;
  updatedAt: string;
}

export interface LeaderboardResponse {
  configured: boolean;
  entries: LeaderboardEntry[];
  mine: { rank: number; score: number; nickname: string } | null;
}

export const leaderboardGames: readonly { id: LeaderboardGameId; labelKey: TranslationKey }[] = [
  { id: 'neverPress', labelKey: 'lb.tab.neverPress' },
  { id: 'memory', labelKey: 'lb.tab.memory' },
  { id: 'timing', labelKey: 'lb.tab.timing' },
  { id: 'search', labelKey: 'lb.tab.search' },
  { id: 'echo', labelKey: 'lb.tab.echo' },
  { id: 'gravity', labelKey: 'lb.tab.gravity' },
  { id: 'bounce', labelKey: 'lb.tab.bounce' },
];

export function formatLeaderboardScore(game: LeaderboardGameId, score: number) {
  const loc = numberLocale();
  if (game === 'search') return `${(score / 1000).toFixed(2)}${t('unit.sec')}`;
  if (game === 'memory') return `${score}${t('unit.cells')}`;
  if (game === 'timing') return `${score}${t('unit.times')}`;
  if (game === 'echo') return `${score}${t('unit.rounds')}`;
  return `${score.toLocaleString(loc)}${t('unit.pts')}`;
}

export interface SubmitRankResult {
  rank: number;
  total: number;
}

let openLeaderboardHandler: ((game?: LeaderboardGameId) => void) | undefined;

export async function submitWebScore(game: LeaderboardGameId, score: number): Promise<SubmitRankResult | null> {
  const rounded = Math.round(score);
  if (!Number.isFinite(rounded) || rounded <= 0) return null;
  try {
    const response = await fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        game,
        playerId: getPlayerId(),
        nickname: getNickname(),
        score: rounded,
      }),
    });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;
    const data = (await response.json()) as { configured?: boolean; rank?: number; total?: number };
    if (data.configured && typeof data.rank === 'number' && typeof data.total === 'number') {
      return { rank: data.rank, total: data.total };
    }
    return null;
  } catch {
    return null;
  }
}

export function reportResultRank(badgeId: string, game: LeaderboardGameId, score: number) {
  const badge = document.getElementById(badgeId) as HTMLButtonElement | null;
  if (badge) {
    badge.hidden = true;
    badge.textContent = '';
    badge.onclick = () => openLeaderboardHandler?.(game);
  }
  const rounded = Math.round(score);
  if (!Number.isFinite(rounded) || rounded <= 0) return;
  const token = String(Date.now() + Math.random());
  if (badge) badge.dataset.rankToken = token;
  void submitWebScore(game, rounded).then(result => {
    if (!result || !badge || badge.dataset.rankToken !== token) return;
    const loc = numberLocale();
    badge.textContent = t('lb.resultBadge', {
      rank: result.rank.toLocaleString(loc),
      total: result.total.toLocaleString(loc),
    });
    badge.hidden = false;
  });
}

export async function syncWebNickname(nickname: string) {
  try {
    await fetch('/api/leaderboard', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        playerId: getPlayerId(),
        nickname,
      }),
    });
  } catch {
    // Ignore offline error.
  }
}

export async function fetchLeaderboard(game: LeaderboardGameId): Promise<LeaderboardResponse> {
  try {
    const params = new URLSearchParams({ game, playerId: getPlayerId() });
    const response = await fetch(`/api/leaderboard?${params.toString()}`, { cache: 'no-store' });
    if (!response.ok) return { configured: false, entries: [], mine: null };
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return { configured: false, entries: [], mine: null };
    }
    const data = (await response.json()) as Partial<LeaderboardResponse>;
    return {
      configured: data.configured === true,
      entries: Array.isArray(data.entries) ? data.entries : [],
      mine: data.mine ?? null,
    };
  } catch {
    return { configured: false, entries: [], mine: null };
  }
}

export function setupLeaderboardModal(getLocalBest: (game: LeaderboardGameId) => number | undefined) {
  const byId = (id: string) => document.getElementById(id)!;
  const backdrop = byId('leaderboard-backdrop');
  const closeBtn = byId('close-leaderboard');
  const tabsEl = byId('leaderboard-tabs');
  const listEl = byId('leaderboard-list');
  const mineEl = byId('leaderboard-mine');
  const statusEl = byId('leaderboard-status');
  const nickForm = byId('nickname-form') as HTMLFormElement;
  const nickInput = byId('nickname-input') as HTMLInputElement;
  const nickStatus = byId('nickname-status');

  let activeGame: LeaderboardGameId = 'neverPress';
  let lastFocused: HTMLElement | null = null;
  let loadSeq = 0;

  const tabButtons = leaderboardGames.map(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lb-tab';
    btn.dataset.game = item.id;
    btn.textContent = t(item.labelKey);
    btn.addEventListener('click', () => {
      activeGame = item.id;
      updateTabs();
      void loadBoard(item.id);
    });
    return btn;
  });
  tabsEl.replaceChildren(...tabButtons);

  function refreshTabLabels() {
    leaderboardGames.forEach((item, idx) => {
      tabButtons[idx].textContent = t(item.labelKey);
    });
  }

  function updateTabs() {
    for (const btn of tabButtons) {
      const selected = btn.dataset.game === activeGame;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
  }

  async function loadBoard(game: LeaderboardGameId) {
    const seq = ++loadSeq;
    statusEl.textContent = t('lb.loading');
    statusEl.hidden = false;
    listEl.replaceChildren();

    const localBest = getLocalBest(game);
    mineEl.textContent =
      localBest !== undefined && localBest > 0
        ? t('lb.localBest', { score: formatLeaderboardScore(game, localBest) })
        : t('lb.noLocalBest');

    const data = await fetchLeaderboard(game);
    if (seq !== loadSeq) return;

    if (!data.configured) {
      statusEl.textContent = t('lb.unconfigured');
      statusEl.hidden = false;
      return;
    }

    if (data.mine) {
      mineEl.textContent = t('lb.myRank', {
        rank: data.mine.rank,
        score: formatLeaderboardScore(game, data.mine.score),
        name: data.mine.nickname,
      });
    }

    if (data.entries.length === 0) {
      statusEl.textContent = t('lb.empty');
      statusEl.hidden = false;
      return;
    }

    statusEl.hidden = true;
    const myId = getPlayerId();
    const fragment = document.createDocumentFragment();
    for (const entry of data.entries) {
      const li = document.createElement('li');
      li.className = 'lb-row';
      if (entry.playerId === myId) li.classList.add('is-mine');

      const rank = document.createElement('span');
      rank.className = 'lb-rank';
      if (entry.rank <= 3) rank.dataset.medal = String(entry.rank);
      rank.textContent = String(entry.rank);

      const name = document.createElement('span');
      name.className = 'lb-name';
      name.textContent = entry.nickname;

      const score = document.createElement('strong');
      score.className = 'lb-score';
      score.textContent = formatLeaderboardScore(game, entry.score);

      li.append(rank, name, score);
      fragment.append(li);
    }
    listEl.replaceChildren(fragment);
  }

  function open(game?: LeaderboardGameId) {
    if (game) activeGame = game;
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    refreshTabLabels();
    nickInput.value = getNickname();
    nickStatus.textContent = '';
    updateTabs();
    backdrop.hidden = false;
    closeBtn.focus();
    void loadBoard(activeGame);
  }

  function close() {
    if (backdrop.hidden) return;
    backdrop.hidden = true;
    lastFocused?.focus();
  }

  nickForm.addEventListener('submit', event => {
    event.preventDefault();
    const saved = setNickname(nickInput.value);
    if (!saved) {
      nickStatus.textContent = t('lb.nicknameErr');
      return;
    }
    nickInput.value = saved;
    nickStatus.textContent = t('lb.nicknameSaved', { name: saved });
    void syncWebNickname(saved).then(() => loadBoard(activeGame));
  });

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', event => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !backdrop.hidden) close();
  });

  openLeaderboardHandler = open;
  return { open, close, refreshTabLabels };
}
