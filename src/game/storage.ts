import { CLASSIC_RULES } from './rules';
import { GameStats, Preferences, VariantRules } from './types';

const PREFS_KEY = 'ricochet_chess_prefs_v1';
const STATS_KEY = 'ricochet_chess_stats_v1';

export const DEFAULT_PREFS: Preferences = {
  mode: 'ai',
  difficulty: 'strong',
  playerSide: 'w',
  muted: false,
  showAllBounces: false,
  variantRules: { ...CLASSIC_RULES },
};

export const DEFAULT_STATS: GameStats = {
  wins: 0,
  losses: 0,
  draws: 0,
  bounceKingCaptures: 0,
  fastestWinMoves: null,
};

function sanitizeRules(raw: Partial<VariantRules> | undefined): VariantRules {
  return {
    maxBounces: raw?.maxBounces === 2 ? 2 : 1,
    bumperPillars: Boolean(raw?.bumperPillars),
    wallCooldown: Boolean(raw?.wallCooldown),
    bankShotOnly: Boolean(raw?.bankShotOnly),
    portalEdges: Boolean(raw?.portalEdges),
  };
}

export function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      mode: parsed.mode === 'pvp' ? 'pvp' : 'ai',
      difficulty: parsed.difficulty === 'casual' ? 'casual' : 'strong',
      playerSide:
        parsed.playerSide === 'b' || parsed.playerSide === 'random' ? parsed.playerSide : 'w',
      muted: Boolean(parsed.muted),
      showAllBounces: Boolean(parsed.showAllBounces),
      variantRules: sanitizeRules(parsed.variantRules),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: Preferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStats(): GameStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<GameStats>;
    return {
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      losses: typeof parsed.losses === 'number' ? parsed.losses : 0,
      draws: typeof parsed.draws === 'number' ? parsed.draws : 0,
      bounceKingCaptures:
        typeof parsed.bounceKingCaptures === 'number' ? parsed.bounceKingCaptures : 0,
      fastestWinMoves:
        typeof parsed.fastestWinMoves === 'number' ? parsed.fastestWinMoves : null,
    };
  } catch {
    return DEFAULT_STATS;
  }
}

export function saveStats(stats: GameStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}
