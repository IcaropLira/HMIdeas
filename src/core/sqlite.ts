// Leitor mínimo de SQLite (somente leitura, sem dependência): o bastante para abrir os arquivos de pincel do
// Clip Studio (.sut), que são bancos SQLite. Lê o esquema (sqlite_master) e as linhas de uma tabela, seguindo
// páginas internas e de overflow. Não entende índices, WAL nem tabelas WITHOUT ROWID — não precisa.
// Formato: https://www.sqlite.org/fileformat.html
export type SqlValue = null | number | string | Uint8Array;
export type SqlRow = Record<string, SqlValue>;

export class SqliteFile {
  private dv: DataView;
  readonly pageSize: number;
  private usable: number;
  private utf: TextDecoder;

  constructor(private bytes: Uint8Array) {
    const magic = new TextDecoder().decode(bytes.subarray(0, 15));
    if (magic !== "SQLite format 3") throw new Error("Não é um arquivo SQLite.");
    this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ps = this.dv.getUint16(16);
    this.pageSize = ps === 1 ? 65536 : ps;
    this.usable = this.pageSize - bytes[20];
    const enc = this.dv.getUint32(56);
    this.utf = new TextDecoder(enc === 2 ? "utf-16le" : enc === 3 ? "utf-16be" : "utf-8");
  }

  /** Tabelas: nome → { página raiz, colunas }. */
  tables(): Map<string, { root: number; columns: string[]; rowidCol: string | null }> {
    const out = new Map<string, { root: number; columns: string[]; rowidCol: string | null }>();
    for (const r of this.scan(1)) {
      const [type, name, , root, sql] = r.values;
      if (type !== "table" || typeof name !== "string" || typeof root !== "number") continue;
      const { columns, rowidCol } = parseColumns(typeof sql === "string" ? sql : "");
      out.set(name, { root, columns, rowidCol });
    }
    return out;
  }

  /** Linhas de uma tabela como objetos coluna → valor ([] se a tabela não existe). */
  rows(table: string): SqlRow[] {
    const t = this.tables().get(table);
    if (!t) return [];
    const out: SqlRow[] = [];
    for (const r of this.scan(t.root)) {
      const row: SqlRow = {};
      t.columns.forEach((c, i) => { row[c] = r.values[i] ?? null; });
      if (t.rowidCol) row[t.rowidCol] = r.rowid; // INTEGER PRIMARY KEY fica NULL no registro: o valor é o rowid
      out.push(row);
    }
    return out;
  }

  private page(n: number): number { return (n - 1) * this.pageSize; }

  /** Percorre uma b-tree de tabela (folhas em ordem). */
  private *scan(root: number): Generator<{ rowid: number; values: SqlValue[] }> {
    const stack = [root];
    const seen = new Set<number>();
    while (stack.length) {
      const pg = stack.pop()!;
      if (seen.has(pg) || pg < 1 || this.page(pg) >= this.bytes.length) continue;
      seen.add(pg);
      const base = this.page(pg);
      const h = base + (pg === 1 ? 100 : 0);
      const type = this.bytes[h];
      const cells = this.dv.getUint16(h + 3);
      if (type === 0x05) {
        // interior: filhos à esquerda de cada célula + o ponteiro mais à direita; empilha ao contrário para sair em ordem
        const kids: number[] = [];
        for (let i = 0; i < cells; i++) kids.push(this.dv.getUint32(base + this.dv.getUint16(h + 12 + 2 * i)));
        kids.push(this.dv.getUint32(h + 8));
        for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
      } else if (type === 0x0d) {
        for (let i = 0; i < cells; i++) {
          let p = base + this.dv.getUint16(h + 8 + 2 * i);
          const [size, a] = this.varint(p); p += a;
          const [rowid, b] = this.varint(p); p += b;
          yield { rowid, values: this.record(this.payload(p, size)) };
        }
      }
    }
  }

  /** Conteúdo completo de uma célula (junta as páginas de overflow). */
  private payload(p: number, size: number): Uint8Array {
    const U = this.usable, X = U - 35;
    if (size <= X) return this.bytes.subarray(p, p + size);
    const M = Math.floor(((U - 12) * 32) / 255) - 23;
    const K = M + ((size - M) % (U - 4));
    const local = K <= X ? K : M;
    const out = new Uint8Array(size);
    out.set(this.bytes.subarray(p, p + local), 0);
    let got = local;
    let next = this.dv.getUint32(p + local);
    const seen = new Set<number>();
    while (got < size && next && !seen.has(next)) {
      seen.add(next);
      const o = this.page(next);
      const n = Math.min(U - 4, size - got);
      out.set(this.bytes.subarray(o + 4, o + 4 + n), got);
      got += n;
      next = this.dv.getUint32(o);
    }
    return out;
  }

  private record(rec: Uint8Array): SqlValue[] {
    const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    const [hsize, a] = varintAt(rec, 0);
    let hp = a, bp = hsize;
    const out: SqlValue[] = [];
    while (hp < hsize) {
      const [t, n] = varintAt(rec, hp); hp += n;
      if (t === 0) out.push(null);
      else if (t >= 1 && t <= 6) {
        const len = [0, 1, 2, 3, 4, 6, 8][t];
        let v = 0;
        // inteiro com sinal, big-endian (até 2^53 sem perder precisão)
        for (let i = 0; i < len; i++) v = v * 256 + rec[bp + i];
        if (rec[bp] & 0x80) v -= 2 ** (8 * len);
        out.push(v); bp += len;
      } else if (t === 7) { out.push(dv.getFloat64(bp)); bp += 8; }
      else if (t === 8) out.push(0);
      else if (t === 9) out.push(1);
      else if (t >= 12 && t % 2 === 0) { const n2 = (t - 12) / 2; out.push(rec.slice(bp, bp + n2)); bp += n2; }
      else if (t >= 13) { const n2 = (t - 13) / 2; out.push(this.utf.decode(rec.subarray(bp, bp + n2))); bp += n2; }
      else out.push(null);
    }
    return out;
  }

  private varint(p: number): [number, number] { return varintAt(this.bytes, p); }
}

function varintAt(b: Uint8Array, p: number): [number, number] {
  let v = 0;
  for (let i = 0; i < 9; i++) {
    const c = b[p + i];
    if (i === 8) return [v * 256 + c, 9];
    v = v * 128 + (c & 0x7f);
    if (!(c & 0x80)) return [v, i + 1];
  }
  return [v, 9];
}

/** Colunas de um CREATE TABLE (nomes na ordem; e qual é o INTEGER PRIMARY KEY, que espelha o rowid). */
export function parseColumns(sql: string): { columns: string[]; rowidCol: string | null } {
  const open = sql.indexOf("("), close = sql.lastIndexOf(")");
  if (open < 0 || close < open) return { columns: [], rowidCol: null };
  const body = sql.slice(open + 1, close);
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of body) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  const columns: string[] = [];
  let rowidCol: string | null = null;
  for (const p of parts) {
    const t = p.trim();
    if (/^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)\b/i.test(t)) continue;
    const m = /^["`[]?([^"`\]\s]+)["`\]]?\s*(.*)$/s.exec(t);
    if (!m) continue;
    columns.push(m[1]);
    if (/^INTEGER\s+PRIMARY\s+KEY/i.test(m[2])) rowidCol = m[1];
  }
  return { columns, rowidCol };
}

/** Leitor de tar (ustar): nome → bytes. Os materiais do Clip Studio vêm empacotados assim. */
export function readTar(bytes: Uint8Array): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  const str = (o: number, n: number) => dec.decode(bytes.subarray(o, o + n)).replace(/\0.*$/s, "");
  let p = 0;
  while (p + 512 <= bytes.length) {
    const name = str(p, 100);
    if (!name) break;
    const size = parseInt(str(p + 124, 12).trim() || "0", 8) || 0;
    const prefix = str(p + 257, 6).startsWith("ustar") ? str(p + 345, 155) : "";
    const type = String.fromCharCode(bytes[p + 156] || 48);
    if (type === "0" || type === "\0") out.set(prefix ? `${prefix}/${name}` : name, bytes.subarray(p + 512, p + 512 + size));
    p += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}
