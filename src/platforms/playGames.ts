import { Capacitor, registerPlugin } from '@capacitor/core';

export type LeaderboardKey =
  | 'neverPress'
  | 'memory'
  | 'timing'
  | 'search'
  | 'echo'
  | 'gravity'
  | 'bounce';

interface PlayGamesPlugin {
  isAuthenticated(): Promise<{ isAuthenticated: boolean }>;
  signIn(): Promise<{ isAuthenticated: boolean }>;
  submitScore(options: { leaderboardId: string; score: number }): Promise<void>;
  showAllLeaderboards(): Promise<void>;
  showLeaderboard(options: { leaderboardId: string }): Promise<void>;
}

const PlayGames = registerPlugin<PlayGamesPlugin>('PlayGames');

const leaderboardIds: Record<LeaderboardKey, string | undefined> = {
  neverPress: import.meta.env.VITE_GPGS_LB_NEVER_PRESS || undefined,
  memory: import.meta.env.VITE_GPGS_LB_MEMORY || undefined,
  timing: import.meta.env.VITE_GPGS_LB_TIMING || undefined,
  search: import.meta.env.VITE_GPGS_LB_SEARCH || undefined,
  echo: import.meta.env.VITE_GPGS_LB_ECHO || undefined,
  gravity: import.meta.env.VITE_GPGS_LB_GRAVITY || undefined,
  bounce: import.meta.env.VITE_GPGS_LB_BOUNCE || undefined,
};

const gpgsEnabled = import.meta.env.VITE_GPGS_ENABLED === 'true';

let authenticated = false;

export function isPlayGamesAvailable() {
  return (
    gpgsEnabled &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android' &&
    Capacitor.isPluginAvailable('PlayGames')
  );
}

export async function initPlayGames() {
  if (!isPlayGamesAvailable()) return false;
  try {
    const status = await PlayGames.isAuthenticated();
    if (status.isAuthenticated) {
      authenticated = true;
      return true;
    }
    const result = await PlayGames.signIn();
    authenticated = result.isAuthenticated;
    return authenticated;
  } catch {
    authenticated = false;
    return false;
  }
}

export async function submitPlayGamesScore(key: LeaderboardKey, score: number) {
  if (!isPlayGamesAvailable()) return;
  const leaderboardId = leaderboardIds[key];
  if (!leaderboardId || !Number.isFinite(score) || score <= 0) return;
  try {
    if (!authenticated) {
      const ok = await initPlayGames();
      if (!ok) return;
    }
    await PlayGames.submitScore({ leaderboardId, score: Math.round(score) });
  } catch {
    // Ignore offline or transient Play Games errors; local records remain intact.
  }
}

export async function openPlayGamesLeaderboards(key?: LeaderboardKey) {
  if (!isPlayGamesAvailable()) return false;
  try {
    if (!authenticated) {
      const ok = await initPlayGames();
      if (!ok) return false;
    }
    const leaderboardId = key ? leaderboardIds[key] : undefined;
    if (leaderboardId) {
      await PlayGames.showLeaderboard({ leaderboardId });
    } else {
      await PlayGames.showAllLeaderboards();
    }
    return true;
  } catch {
    return false;
  }
}
