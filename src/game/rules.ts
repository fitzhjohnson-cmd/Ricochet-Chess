import { BounceEdge, EdgeCooldowns, Square, VariantPresetId, VariantRules } from './types';

export const CLASSIC_RULES: VariantRules = {
  maxBounces: 1,
  bumperPillars: false,
  wallCooldown: false,
  bankShotOnly: false,
  portalEdges: false,
};

// Symmetrical center bumpers: c4 (light) and f5 (dark) keep d/e pawn pushes open
// and affect both light- and dark-squared bishops fairly.
export const BUMPER_SQUARES: readonly Square[] = [
  { row: 4, col: 2 }, // c4
  { row: 3, col: 5 }, // f5
];

export interface VariantPreset {
  id: Exclude<VariantPresetId, 'custom'>;
  label: string;
  shortLabel: string;
  description: string;
  rules: VariantRules;
}

export const VARIANT_PRESETS: readonly VariantPreset[] = [
  {
    id: 'classic',
    label: 'Classic',
    shortLabel: 'Classic',
    description: '1 bishop bounce off empty edges starting Move 2.',
    rules: CLASSIC_RULES,
  },
  {
    id: 'pinball',
    label: 'Pinball 2×',
    shortLabel: 'Pinball',
    description: 'Bishops can chain up to 2 empty-edge bounces in one move.',
    rules: { ...CLASSIC_RULES, maxBounces: 2 },
  },
  {
    id: 'bumpers',
    label: 'Bumpers',
    shortLabel: 'Bumpers',
    description: 'Neutral brass pillars on c4 and f5 deflect bishops 90°.',
    rules: { ...CLASSIC_RULES, bumperPillars: true },
  },
  {
    id: 'cooldown',
    label: 'Wall Cooldown',
    shortLabel: 'Cooldown',
    description: 'Bouncing off a wall puts that edge on cooldown for 1 full turn.',
    rules: { ...CLASSIC_RULES, wallCooldown: true },
  },
  {
    id: 'bankshot',
    label: 'Bank-Shot',
    shortLabel: 'Bank-Shot',
    description: 'Kings can only be captured via a bishop bounce move.',
    rules: { ...CLASSIC_RULES, bankShotOnly: true },
  },
  {
    id: 'portals',
    label: 'Portal Rooks',
    shortLabel: 'Portals',
    description: 'Rooks wrap once across opposite edges if both edge squares are clear.',
    rules: { ...CLASSIC_RULES, portalEdges: true },
  },
];

export function sameVariantRules(a: VariantRules, b: VariantRules): boolean {
  return (
    a.maxBounces === b.maxBounces &&
    a.bumperPillars === b.bumperPillars &&
    a.wallCooldown === b.wallCooldown &&
    a.bankShotOnly === b.bankShotOnly &&
    a.portalEdges === b.portalEdges
  );
}

export function getPresetId(rules: VariantRules): VariantPresetId {
  const found = VARIANT_PRESETS.find((p) => sameVariantRules(p.rules, rules));
  return found ? found.id : 'custom';
}

export function isClassicRules(rules: VariantRules): boolean {
  return sameVariantRules(rules, CLASSIC_RULES);
}

export function encodeVariantRules(rules: VariantRules): string {
  return [
    rules.maxBounces === 2 ? '2' : '1',
    rules.bumperPillars ? '1' : '0',
    rules.wallCooldown ? '1' : '0',
    rules.bankShotOnly ? '1' : '0',
    rules.portalEdges ? '1' : '0',
  ].join('-');
}

export function decodeVariantRules(code?: string | null): VariantRules {
  if (!code || typeof code !== 'string') return { ...CLASSIC_RULES };
  const parts = code.split('-');
  if (parts.length !== 5) return { ...CLASSIC_RULES };
  return {
    maxBounces: parts[0] === '2' ? 2 : 1,
    bumperPillars: parts[1] === '1',
    wallCooldown: parts[2] === '1',
    bankShotOnly: parts[3] === '1',
    portalEdges: parts[4] === '1',
  };
}

export function getActiveRuleTags(rules: VariantRules): string[] {
  const tags: string[] = [];
  if (rules.maxBounces === 2) tags.push('2× Bounce');
  if (rules.bumperPillars) tags.push('Bumpers');
  if (rules.wallCooldown) tags.push('Wall Cooldown');
  if (rules.bankShotOnly) tags.push('Bank-Shot King');
  if (rules.portalEdges) tags.push('Portal Rooks');
  return tags;
}

export function formatRulesSummary(rules: VariantRules): string {
  const preset = VARIANT_PRESETS.find((p) => sameVariantRules(p.rules, rules));
  if (preset && preset.id !== 'classic') return preset.label;
  const tags = getActiveRuleTags(rules);
  if (tags.length === 0) return 'Classic';
  return tags.join(' · ');
}

export function isBumperSquare(rules: VariantRules, row: number, col: number): boolean {
  if (!rules.bumperPillars) return false;
  return BUMPER_SQUARES.some((sq) => sq.row === row && sq.col === col);
}

const EDGE_TO_CODE: Record<BounceEdge, string> = {
  top: 't',
  bottom: 'b',
  left: 'l',
  right: 'r',
};

const CODE_TO_EDGE: Record<string, BounceEdge> = {
  t: 'top',
  b: 'bottom',
  l: 'left',
  r: 'right',
};

export function encodeCooldowns(cooled: EdgeCooldowns): string {
  const parts: string[] = [];
  for (const edge of ['top', 'bottom', 'left', 'right'] as BounceEdge[]) {
    const val = cooled[edge] ?? 0;
    if (val > 0) parts.push(`${EDGE_TO_CODE[edge]}${Math.min(9, Math.round(val))}`);
  }
  return parts.join(',');
}

export function decodeCooldowns(raw?: string | null): EdgeCooldowns {
  const out: EdgeCooldowns = {};
  if (!raw || typeof raw !== 'string') return out;
  for (const token of raw.split(',')) {
    const edge = CODE_TO_EDGE[token[0]];
    const n = Number(token.slice(1));
    if (edge && Number.isInteger(n) && n > 0) {
      out[edge] = Math.min(9, n);
    }
  }
  return out;
}

export function isEdgeCooled(cooled: EdgeCooldowns, edge: BounceEdge): boolean {
  return (cooled[edge] ?? 0) > 0;
}

export function isValidVariantCode(code: string): boolean {
  return /^[12]-[01]-[01]-[01]-[01]$/.test(code);
}
