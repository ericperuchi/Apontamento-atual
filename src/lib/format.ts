export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatStamp(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatDateISO(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeBR(stamp: string): string {
  if (!stamp) return '—';
  const datePart = stamp.slice(0, 10);
  const timePart = stamp.slice(11, 16);
  const parts = datePart.split('-');
  if (parts.length !== 3) return stamp;
  return timePart ? `${parts[2]}/${parts[1]}/${parts[0]} ${timePart}` : `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function parseStamp(stamp: string): Date {
  const normalized = stamp.includes('T') ? stamp : stamp.replace(' ', 'T');
  return new Date(normalized);
}

export function toDatetimeLocalValue(stamp: string): string {
  if (!stamp) return '';
  return `${stamp.slice(0, 10)}T${stamp.slice(11, 16)}`;
}

export function fromDatetimeLocalValue(val: string): string {
  if (!val) return '';
  const [datePart, timePart = '00:00'] = val.split('T');
  return `${datePart} ${timePart.slice(0, 5)}:00`;
}

export function formatNumber(v: number, maxDecimals = 0): string {
  if (!Number.isFinite(v)) return '0';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(v);
}

export function formatDecimal(v: number, decimals = 1): string {
  if (!Number.isFinite(v)) return '0,0';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(v);
}

export function formatHours(v: number): string {
  return `${formatDecimal(v, 2)} h`;
}

export function formatPercent(v: number): string {
  return `${formatDecimal(v, 1)}%`;
}

export function parseLocaleNumber(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

export function compareOpAsc(a: string, b: string): number {
  const cleanA = (a ?? '').trim();
  const cleanB = (b ?? '').trim();
  const numMatchA = cleanA.match(/\d+/);
  const numMatchB = cleanB.match(/\d+/);
  if (numMatchA && numMatchB) {
    const numA = Number(numMatchA[0]);
    const numB = Number(numMatchB[0]);
    if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
      return numA - numB;
    }
  }
  return cleanA.localeCompare(cleanB, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
