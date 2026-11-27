-- ARCADE MINI Web Leaderboard (Cloudflare D1)
CREATE TABLE IF NOT EXISTS leaderboard_scores (
  game TEXT NOT NULL,
  player_id TEXT NOT NULL,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (game, player_id)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_game_desc
  ON leaderboard_scores (game, score DESC, updated_at ASC);

CREATE INDEX IF NOT EXISTS idx_leaderboard_game_asc
  ON leaderboard_scores (game, score ASC, updated_at ASC);
