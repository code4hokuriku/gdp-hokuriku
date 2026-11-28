// data/hokuriku.db → data.js（静的サイト用データ）
// 実行: deno task build
// <script src="data.js"> で読むので file:// で index.html を直接開いても動く。
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(new URL("./data/hokuriku.db", import.meta.url).pathname, { readOnly: true });
type Row = Record<string, unknown>;
const all = (sql: string) => db.prepare(sql).all() as Row[];
const round = (v: number) => v; // 丸めない（旧サーバーAPIと完全一致。gzip後 +14KB 程度）

const obs: Record<string, Record<number, [number, number][]>> = {};
for (const r of all("SELECT indicator_id, pref_code, year, value FROM observations ORDER BY indicator_id, pref_code, year")) {
  ((obs[r.indicator_id as string] ??= {})[r.pref_code as number] ??= []).push([r.year as number, round(r.value as number)]);
}

// 産業別は名目のみ（実質の連鎖価格は加法整合性がなく寄与分解に使わない）
const industries = all("SELECT name, parent, sort_order, is_total FROM industries ORDER BY sort_order");
const secYears = all("SELECT DISTINCT year FROM sector_gdp ORDER BY year").map((r) => r.year as number);
const indIndex = new Map(industries.map((r, i) => [r.name as string, i]));
const sector: Record<number, (number | null)[][]> = {}; // pref -> [industry][yearIndex]
for (const r of all("SELECT pref_code, year, industry, value_mil_yen FROM sector_gdp WHERE kind='nominal'")) {
  const grid = (sector[r.pref_code as number] ??= industries.map(() => secYears.map(() => null)));
  grid[indIndex.get(r.industry as string)!][secYears.indexOf(r.year as number)] = Math.round(r.value_mil_yen as number);
}

const yr = all("SELECT MIN(year) lo, MAX(year) hi FROM observations WHERE indicator_id='gdp_real'")[0];
const data = {
  meta: Object.fromEntries(all("SELECT key, value FROM meta").map((r) => [r.key, r.value])),
  sources: all("SELECT id, name, publisher, url, license, credit, notes FROM sources"),
  regions: all("SELECT id, name FROM regions"),
  years: { min: yr.lo, max: yr.hi },
  prefectures: all("SELECT code, name, short_name, region_id, is_hokuriku FROM prefectures ORDER BY code"),
  indicators: all("SELECT id, name, unit, category, derived_from, notes, source_id FROM indicators ORDER BY category, id"),
  obs,
  industries,
  sector: { years: secYears, unit: "百万円", values: sector },
  catalog: all("SELECT id, title, category_no, is_open, license, page_url FROM site_datasets ORDER BY category_no, id"),
};

const out = new URL("./data.js", import.meta.url);
await Deno.writeTextFile(out, `// 自動生成: deno task build（編集しない）\nglobalThis.GDP_DATA = ${JSON.stringify(data)};\n`);
console.log(`wrote ${out.pathname} (${(await Deno.stat(out)).size.toLocaleString()} bytes)`);
