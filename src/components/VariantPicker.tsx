import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  VARIANT_PRESETS,
  formatRulesSummary,
  getPresetId,
} from '../game/rules';
import { VariantRules } from '../game/types';

interface VariantPickerProps {
  value: VariantRules;
  onChange: (next: VariantRules) => void;
}

export const VariantPicker: React.FC<VariantPickerProps> = ({ value, onChange }) => {
  const [showCustom, setShowCustom] = useState(false);
  const activePreset = getPresetId(value);

  const toggleFlag = (key: 'bumperPillars' | 'wallCooldown' | 'bankShotOnly' | 'portalEdges') => {
    onChange({ ...value, [key]: !value[key] });
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-ink-muted">Ricochet rules</label>
        <button
          type="button"
          onClick={() => setShowCustom((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-brass hover:text-brass-soft transition-colors"
        >
          <span>{showCustom ? 'Hide custom' : 'Customize'}</span>
          {showCustom ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-canvas border border-line">
        {VARIANT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            title={preset.description}
            onClick={() => onChange({ ...preset.rules })}
            className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
              activePreset === preset.id
                ? 'bg-surface-elevated text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {preset.shortLabel}
          </button>
        ))}
      </div>

      <p className="text-[11px] leading-snug text-ink-muted/90">
        {activePreset === 'custom'
          ? `Custom: ${formatRulesSummary(value)}`
          : VARIANT_PRESETS.find((p) => p.id === activePreset)?.description}
      </p>

      {showCustom && (
        <div className="rounded-lg border border-line bg-canvas/70 p-2.5 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-muted">Max bounces per bishop move</span>
            <div className="inline-flex rounded-md border border-line bg-surface p-0.5">
              {([1, 2] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onChange({ ...value, maxBounces: n })}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                    value.maxBounces === n
                      ? 'bg-brass text-[#14161A] font-semibold'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {n}×
                </button>
              ))}
            </div>
          </div>

          {(
            [
              {
                key: 'bumperPillars',
                label: 'Center bumpers (c4, f5)',
              },
              {
                key: 'wallCooldown',
                label: 'Wall cooldown (1 turn)',
              },
              {
                key: 'bankShotOnly',
                label: 'Bank-shot King capture only',
              },
              {
                key: 'portalEdges',
                label: 'Portal Rooks (wrap edges)',
              },
            ] as const
          ).map((opt) => (
            <label
              key={opt.key}
              className="flex items-center justify-between gap-2 cursor-pointer text-ink-muted hover:text-ink"
            >
              <span>{opt.label}</span>
              <input
                type="checkbox"
                checked={value[opt.key]}
                onChange={() => toggleFlag(opt.key)}
                className="h-3.5 w-3.5 rounded border-line accent-[#D99B38] cursor-pointer"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
};
