import React from 'react';
import { Eye, MousePointerClick } from 'lucide-react';

interface OutboundMetricsCounterProps {
  impressionsCount: number;
  clicksCount: number;
  className?: string;
}

function formatCompactCount(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1).replace('.', ',')}k`;
  return String(Math.floor(value));
}

export const OutboundMetricsCounter: React.FC<OutboundMetricsCounterProps> = ({
  impressionsCount,
  clicksCount,
  className = '',
}) => {
  return (
    <div
      className={`inline-flex items-center gap-2.5 text-[11px] text-outline tabular-nums select-none ${className}`}
    >
      <span
        className="inline-flex items-center gap-1"
        title={`Prikazi v seznamu: ${impressionsCount}`}
        aria-label={`Prikazi v seznamu: ${impressionsCount}`}
      >
        <Eye className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>{formatCompactCount(impressionsCount)}</span>
      </span>
      <span
        className="inline-flex items-center gap-1"
        title={`Kliki na zunanjo povezavo: ${clicksCount}`}
        aria-label={`Kliki na zunanjo povezavo: ${clicksCount}`}
      >
        <MousePointerClick className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span>{formatCompactCount(clicksCount)}</span>
      </span>
    </div>
  );
};
