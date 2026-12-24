import React, { useMemo } from 'react';

interface Props {
  enabled: boolean;
  label: string;
}

export const WatermarkOverlay: React.FC<Props> = ({ enabled, label }) => {
  const bgUrl = useMemo(() => {
    const safe = label.replace(/[<>&'"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="190">
      <text x="20" y="105" transform="rotate(-24 160 95)" fill="#0f172a" font-family="Inter, PingFang SC, sans-serif" font-size="14" font-weight="600">${safe}</text>
    </svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
  }, [label]);

  if (!enabled) return null;

  return (
    <div
      className="watermark-layer"
      aria-hidden="true"
      style={{ backgroundImage: bgUrl }}
    />
  );
};
