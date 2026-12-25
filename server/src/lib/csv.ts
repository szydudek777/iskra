/** Prosty czytnik CSV (RFC 4180): cudzysłowy, przecinek albo średnik, BOM, dowolne końce linii. */
export interface CsvRow { line: number; cells: string[] }
export interface Csv { delimiter: ',' | ';' | '\t'; header: string[]; rows: CsvRow[] }

/** Separator rozpoznajemy po nagłówku (Excel w polskiej wersji zapisuje średniki). */
function detectDelimiter(text: string): Csv['delimiter'] {
  const first = text.slice(0, (text.search(/[\r\n]/) + 1 || text.length + 1) - 1);
  const count = (d: string) => first.split(d).length;
  return ([',', ';', '\t'] as const).reduce((a, b) => (count(b) > count(a) ? b : a));
}

export function parseCsv(input: string): Csv {
  const text = input.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const out: CsvRow[] = [];
  let cells: string[] = [], cell = '', quoted = false, line = 1, startLine = 1;
  const endRow = () => {
    cells.push(cell); cell = '';
    if (cells.some((c) => c.trim())) out.push({ line: startLine, cells: cells.map((c) => c.trim()) });
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else { if (c === '\n') line++; cell += c; }
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === delimiter) { cells.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow(); line++; startLine = line;
    } else cell += c;
  }
  endRow();
  const [head, ...rows] = out;
  return { delimiter, header: head?.cells ?? [], rows };
}
