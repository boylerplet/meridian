// Mirrors client/js/ui.js's downloadCsv escaping convention exactly, just
// server-side (that one builds a Blob in the browser; this returns a string
// for the HTTP response body).
export function toCsv(headers: string[], rows: (string | number | boolean | null)[][]): string {
  const escape = (v: string | number | boolean | null): string => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(escape).join(',')];
  for (const row of rows) lines.push(row.map(escape).join(','));
  return lines.join('\n');
}
