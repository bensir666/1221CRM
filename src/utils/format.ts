export function maskPhoneDisplay(raw = ''): string {
  const cleaned = String(raw).trim();
  if (!cleaned) return '—';
  if (cleaned.length <= 7) return cleaned.slice(0, 2) + '****' + cleaned.slice(-2);
  return `${cleaned.slice(0, Math.min(7, cleaned.length - 4))}****${cleaned.slice(-3)}`;
}

export function formatUsd(amount = 0): string {
  return '$' + Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

export function formatDateShort(iso = ''): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}

export function formatDateTime(iso = ''): string {
  if (!iso) return '—';
  return iso.replace('T', ' ').slice(0, 16);
}

export function daysSince(iso = ''): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.floor((Date.now() - ms) / 86400000));
}

export function daysUntil(iso = ''): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 0;
  return Math.ceil((ms - Date.now()) / 86400000);
}

export function parseCsvLeads(text: string): Array<{
  customerName: string;
  companyName: string;
  whatsapp: string;
  country: string;
  source: string;
  categories: string[];
  notes: string;
}> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const rows: Array<{
    customerName: string;
    companyName: string;
    whatsapp: string;
    country: string;
    source: string;
    categories: string[];
    notes: string;
  }> = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && (cols[0].includes('姓名') || cols[0].toLowerCase().includes('name'))) {
      continue;
    }
    if (!cols[0] && !cols[2]) continue;
    rows.push({
      customerName: cols[0] || '海外询盘买家',
      companyName: cols[1] || '',
      whatsapp: cols[2] || '',
      country: cols[3] || '尼日利亚 (Nigeria)',
      source: (cols[4] || 'facebook').toLowerCase().includes('ins') ? 'instagram' : 'facebook',
      categories: cols[5] ? cols[5].split(/[|/、]/).filter(Boolean) : ['瓷砖', '卫浴'],
      notes: cols[6] || '社媒广告表批量导入',
    });
  }
  return rows;
}
