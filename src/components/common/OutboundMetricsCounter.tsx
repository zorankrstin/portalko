import React from 'react';
import { Eye, MousePointerClick } from 'lucide-react';

interface OutboundMetricsCounterProps {
  impressionsCount: number;
  clicksCount: number;
  isExternalLink?: boolean;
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
  isExternalLink = true,
  className = '',
}) => {
  const clicksLabel = isExternalLink
    ? `Kliki na zunanjo povezavo: ${clicksCount}`
    : `Kliki na notranjo povezavo: ${clicksCount}`;

  return (
    <div
      className={`inline-flex items-center gap-1 text-[12px] font-medium leading-none text-on-surface-variant tabular-nums select-none shrink-0 ${className}`}
    >
      <span
        className="h-7 px-2 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap"
        title={`Prikazi v seznamu: ${impressionsCount}`}
        aria-label={`Prikazi v seznamu: ${impressionsCount}`}
      >
        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="leading-none">{formatCompactCount(impressionsCount)}</span>
      </span>
      <span
        className="h-7 px-2 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap"
        title={clicksLabel}
        aria-label={clicksLabel}
      >
        <MousePointerClick className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="leading-none">{formatCompactCount(clicksCount)}</span>
      </span>
    </div>
  );
};
