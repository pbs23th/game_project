interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

interface PagesContext {
  request: Request;
  env: Env;
}

interface GameSpec {
  lowerIsBetter: boolean;
  min: number;
  max: number;
}

const GAMES: Record<string, GameSpec> = {
  neverPress: { lowerIsBetter: false, min: 100, max: 150_000 },
  memory: { lowerIsBetter: false, min: 1, max: 100 },
  timing: { lowerIsBetter: false, min: 1, max: 500 },
  search: { lowerIsBetter: true, min: 2_500, max: 600_000 },
  echo: { lowerIsBetter: false, min: 1, max: 200 },
  gravity: { lowerIsBetter: false, min: 20, max: 500_000 },
  bounce: { lowerIsBetter: false, min: 100, max: 500_000 },
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function sanitizeNickname(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 12) return null;
  return cleaned;
}

function sanitizePlayerId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(trimmed)) return null;
  return trimmed;
}

export async function onRequestGet({ request, env }: PagesContext) {
  if (!env.DB) {
    return json({ configured: false, entries: [], mine: null });
  }
  const url = new URL(request.url);
  const game = url.searchParams.get('game') ?? '';
  const spec = GAMES[game];
  if (!spec) return json({ error: 'invalid_game' }, 400);

  const playerId = sanitizePlayerId(url.searchParams.get('playerId'));
  const order = spec.lowerIsBetter ? 'ASC' : 'DESC';

  const { results } = await env.DB.prepare(
    `SELECT player_id, nickname, score, updated_at
     FROM leaderboard_scores
     WHERE game = ?1
     ORDER BY score ${order}, updated_at ASC
     LIMIT 50`,
  )
    .bind(game)
    .all<{ player_id: string; nickname: string; score: number; updated_at: string }>();

  const entries = results.map((row, index) => ({
    rank: index + 1,
    playerId: row.player_id,
    nickname: row.nickname,
    score: row.score,
    updatedAt: row.updated_at,
  }));

  let mine: { rank: number; score: number; nickname: string } | null = null;
  if (playerId) {
    const found = entries.find(item => item.playerId === playerId);
    if (found) {
      mine = { rank: found.rank, score: found.score, nickname: found.nickname };
    } else {
      const myRow = await env.DB.prepare(
        `SELECT nickname, score, updated_at
         FROM leaderboard_scores
         WHERE game = ?1 AND player_id = ?2`,
      )
        .bind(game, playerId)
        .first<{ nickname: string; score: number; updated_at: string }>();

      if (myRow) {
        const cmp = spec.lowerIsBetter ? '<' : '>';
        const ahead = await env.DB.prepare(
          `SELECT COUNT(*) AS count
           FROM leaderboard_scores
           WHERE game = ?1
             AND (score ${cmp} ?2 OR (score = ?2 AND updated_at < ?3))`,
        )
          .bind(game, myRow.score, myRow.updated_at)
          .first<{ count: number }>();

        mine = {
          rank: Number(ahead?.count ?? 0) + 1,
          score: myRow.score,
          nickname: myRow.nickname,
        };
      }
    }
  }

  return json({ configured: true, game, entries, mine });
}

export async function onRequestPost({ request, env }: PagesContext) {
  if (!env.DB) {
    return json({ configured: false, saved: false }, 200);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const game = typeof body.game === 'string' ? body.game : '';
  const spec = GAMES[game];
  if (!spec) return json({ error: 'invalid_game' }, 400);

  const playerId = sanitizePlayerId(body.playerId);
  if (!playerId) return json({ error: 'invalid_player' }, 400);

  const nickname = sanitizeNickname(body.nickname);
  if (!nickname) return json({ error: 'invalid_nickname' }, 400);

  const score = typeof body.score === 'number' ? Math.round(body.score) : NaN;
  if (!Number.isFinite(score) || score < spec.min || score > spec.max) {
    return json({ error: 'invalid_score' }, 400);
  }

  const betterOp = spec.lowerIsBetter ? '<' : '>';
  await env.DB.prepare(
    `INSERT INTO leaderboard_scores (game, player_id, nickname, score, updated_at)
     VALUES (?1, ?2, ?3, ?4, datetime('now'))
     ON CONFLICT(game, player_id) DO UPDATE SET
       nickname = excluded.nickname,
       score = CASE
         WHEN excluded.score ${betterOp} leaderboard_scores.score THEN excluded.score
         ELSE leaderboard_scores.score
       END,
       updated_at = CASE
         WHEN excluded.score ${betterOp} leaderboard_scores.score THEN datetime('now')
         ELSE leaderboard_scores.updated_at
       END`,
  )
    .bind(game, playerId, nickname, score)
    .run();

  const savedRow = await env.DB.prepare(
    `SELECT score, updated_at FROM leaderboard_scores WHERE game = ?1 AND player_id = ?2`,
  )
    .bind(game, playerId)
    .first<{ score: number; updated_at: string }>();

  if (!savedRow) {
    return json({ configured: true, saved: true, rank: null, total: 0 });
  }

  const ahead = await env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM leaderboard_scores
     WHERE game = ?1
       AND (score ${betterOp} ?2 OR (score = ?2 AND updated_at < ?3))`,
  )
    .bind(game, savedRow.score, savedRow.updated_at)
    .first<{ count: number }>();

  const totalRow = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM leaderboard_scores WHERE game = ?1`,
  )
    .bind(game)
    .first<{ count: number }>();

  return json({
    configured: true,
    saved: true,
    rank: Number(ahead?.count ?? 0) + 1,
    total: Number(totalRow?.count ?? 1),
    bestScore: savedRow.score,
  });
}

export async function onRequestPatch({ request, env }: PagesContext) {
  if (!env.DB) {
    return json({ configured: false, updated: false }, 200);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const playerId = sanitizePlayerId(body.playerId);
  if (!playerId) return json({ error: 'invalid_player' }, 400);

  const nickname = sanitizeNickname(body.nickname);
  if (!nickname) return json({ error: 'invalid_nickname' }, 400);

  await env.DB.prepare(
    `UPDATE leaderboard_scores SET nickname = ?1 WHERE player_id = ?2`,
  )
    .bind(nickname, playerId)
    .run();

  return json({ configured: true, updated: true });
}
