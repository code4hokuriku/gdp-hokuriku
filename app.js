// 都道府県GDP 比較 — フロントエンド（依存なし、SVG 手描き、サーバー不要）
(() => {
const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

const api = createGdpApi(globalThis.GDP_DATA).query;

// ---------- 小道具 ----------
function svgEl(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function text(parent, x, y, s, attrs = {}) {
  const t = svgEl("text", { x, y, ...attrs }, parent);
  t.textContent = s;
  return t;
}
const scale = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1;
  const step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
const fmt = (v, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? "—" : v.toLocaleString("ja-JP", { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v) => (v === null || v === undefined ? "—" : `${v >= 0 ? "+" : ""}${fmt(v)}%`);
const compact = (v) => {
  const a = Math.abs(v);
  if (a >= 1e8) return `${fmt(v / 1e8, 1)}億`;
  if (a >= 1e4) return `${fmt(v / 1e4, a >= 1e6 ? 0 : 1)}万`;
  return fmt(v, a < 10 ? 2 : 0);
};
const shortName = (n) => (n === "北海道" ? n : n.replace(/[都府県]$/, ""));
const median = (a) => {
  const s = a.filter((v) => v != null).sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};
const widthOf = (node) => Math.max(320, Math.floor(node.clientWidth));

// ---------- ツールチップ ----------
const tip = $("tip");
function showTip(evt, title, rows) {
  tip.replaceChildren();
  const h = document.createElement("div");
  h.className = "t-title";
  h.textContent = title;
  tip.appendChild(h);
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "t-row";
    const l = document.createElement("span");
    if (r.color) {
      const k = document.createElement("span");
      k.className = "t-key";
      k.style.background = r.color;
      l.appendChild(k);
    }
    l.appendChild(document.createTextNode(r.label));
    const v = document.createElement("b");
    v.textContent = r.value;
    row.append(l, v);
    tip.appendChild(row);
  }
  tip.hidden = false;
  let x, y;
  if (evt.clientX !== undefined && evt.type !== "focus") { x = evt.clientX; y = evt.clientY; }
  else { const b = evt.target.getBoundingClientRect(); x = b.right; y = b.top; }
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = `${Math.min(window.innerWidth - tw - 8, x + 14)}px`;
  tip.style.top = `${Math.max(8, Math.min(window.innerHeight - th - 8, y - th - 10))}px`;
}
const hideTip = () => (tip.hidden = true);
function hover(node, fn) {
  node.setAttribute("tabindex", "0");
  node.addEventListener("pointermove", (e) => fn(e));
  node.addEventListener("focus", (e) => fn(e));
  node.addEventListener("pointerleave", hideTip);
  node.addEventListener("blur", hideTip);
}

// ---------- 状態 ----------
const state = { from: 2011, to: 2023, sel: [16, 17, 18], sx: "pop_growth", sy: "gdp_growth", ind: "gdp_real", mode: "index", sp: 17, slevel: "top" };
function readHash() {
  const q = new URLSearchParams(location.hash.slice(1));
  for (const k of ["from", "to", "sp"]) if (q.has(k)) state[k] = Number(q.get(k));
  for (const k of ["sx", "sy", "ind", "mode", "slevel"]) if (q.has(k)) state[k] = q.get(k);
  if (q.has("sel")) {
    const s = q.get("sel").split(",").map(Number).filter((n) => n >= 1 && n <= 47);
    if (s.length === 3) state.sel = s;
  }
}
function writeHash() {
  const q = new URLSearchParams({ ...state, sel: state.sel.join(",") });
  history.replaceState(null, "", `#${q}`);
}
const colorOf = (code) => {
  const i = state.sel.indexOf(code);
  return i >= 0 ? SERIES[i] : null;
};

const VARS = {
  gdp_growth: { label: "実質GDP成長率（年率%）", f: pct },
  pop_growth: { label: "人口増減率（年率%）", f: pct },
  workers_growth: { label: "就業者数の伸び（年率%）", f: pct },
  productivity_growth: { label: "労働生産性の伸び（年率%）", f: pct },
  per_capita_growth: { label: "1人当たり実質GDPの伸び（年率%）", f: pct },
  employment_ratio_change: { label: "就業者／人口の変化（年率%pt）", f: pct },
  productivity_level: { label: "労働生産性 終点年（千円/人）", f: (v) => fmt(v, 0) },
  income_per_capita: { label: "1人当たり県民所得 終点年（千円）", f: (v) => fmt(v, 0) },
  startup_rate_avg: { label: "開業率 期間平均（%）", f: (v) => fmt(v) + "%" },
};

// ---------- 初期化 ----------
let PREFS, META, INDICATORS;
async function init() {
  readHash();
  [PREFS, META, INDICATORS] = await Promise.all([api("/api/prefectures"), api("/api/meta"), api("/api/indicators")]);
  const opt = (sel, value, label) => { const o = document.createElement("option"); o.value = value; o.textContent = label; sel.appendChild(o); };
  for (let y = META.years.min; y <= META.years.max; y++) { opt($("from"), y, `${y}年度`); opt($("to"), y, `${y}年度`); }
  for (const id of ["p1", "p2", "p3", "sp"]) for (const p of PREFS) opt($(id), p.code, p.name);
  for (const [k, v] of Object.entries(VARS)) { opt($("sx"), k, v.label); opt($("sy"), k, v.label); }
  for (const i of INDICATORS) if (!i.id.startsWith("estab_")) opt($("ind"), i.id, `${i.name}（${i.unit}）`);

  const bind = (id, key, num = false) => {
    const e = $(id);
    e.value = state[key];
    e.addEventListener("change", () => { state[key] = num ? Number(e.value) : e.value; render(); });
  };
  bind("from", "from", true); bind("to", "to", true); bind("sx", "sx"); bind("sy", "sy");
  bind("ind", "ind"); bind("mode", "mode"); bind("sp", "sp", true); bind("slevel", "slevel");
  ["p1", "p2", "p3"].forEach((id, i) => {
    $(id).value = state.sel[i];
    $(id).addEventListener("change", () => { state.sel[i] = Number($(id).value); render(); });
  });

  // 出典とカタログ
  for (const s of META.sources.filter((s) => s.url)) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = s.url; a.textContent = `${s.publisher}「${s.name}」`; a.rel = "noopener";
    li.append(a, document.createTextNode(` — ${s.credit}。${s.license}`));
    $("sources").appendChild(li);
  }
  const meta = document.createElement("li");
  meta.textContent = `収録: ${META.meta.cao_vintage}／${META.meta.mhlw_vintage}（DB作成 ${META.meta.built_at}）`;
  $("sources").appendChild(meta);
  for (const c of await api("/api/catalog")) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = c.page_url; a.textContent = `${c.id} ${c.title.replace(/^[０-９\d－\-．.]+/, "")}`; a.rel = "noopener";
    li.appendChild(a);
    if (!c.is_open) { li.className = "closed"; li.appendChild(document.createTextNode("（※オープンデータ対象外）")); }
    $("catalog").appendChild(li);
  }

  let t;
  addEventListener("resize", () => { clearTimeout(t); t = setTimeout(render, 150); });
  render();
}

async function render() {
  if (state.from >= state.to) { state.to = Math.min(META.years.max, state.from + 1); state.from = state.to - 1; $("from").value = state.from; $("to").value = state.to; }
  writeHash();
  document.querySelectorAll(".chart").forEach((c) => c.classList.add("loading"));
  const [growth, series, sectors] = await Promise.all([
    api(`/api/growth?from=${state.from}&to=${state.to}`),
    api(`/api/series?indicator=${state.ind}&from=${state.from}&to=${state.to}`),
    api(`/api/sectors?pref=${state.sp}&from=${state.from}&to=${state.to}&level=${state.slevel}`),
  ]);
  renderTiles(growth);
  renderRank(growth);
  renderScatter(growth);
  renderLine(series);
  renderSector(sectors);
  document.querySelectorAll(".chart").forEach((c) => c.classList.remove("loading"));
}

// ---------- KPI タイル ----------
function rankOf(rows, key, code) {
  const s = [...rows].filter((r) => r[key] != null).sort((a, b) => b[key] - a[key]);
  return s.findIndex((r) => r.code === code) + 1;
}
function renderTiles(g) {
  const box = $("tiles");
  box.replaceChildren();
  state.sel.forEach((code, i) => {
    const r = g.rows.find((x) => x.code === code);
    const tile = document.createElement("article");
    tile.className = "tile";
    const head = document.createElement("div");
    head.className = "tile-head";
    const k = document.createElement("span");
    k.className = `key key-${i + 1}`;
    head.append(k, document.createTextNode(r.name));
    const big = document.createElement("div");
    big.className = "tile-big";
    big.textContent = pct(r.gdp_growth);
    const small = document.createElement("small");
    small.textContent = `実質GDP年率・${rankOf(g.rows, "gdp_growth", code)}位/47`;
    big.appendChild(small);
    const dl = document.createElement("dl");
    const add = (dt, dd) => { const a = document.createElement("dt"); a.textContent = dt; const b = document.createElement("dd"); b.textContent = dd; dl.append(a, b); };
    add("人口", pct(r.pop_growth));
    add("就業者数", `${pct(r.workers_growth)}（${rankOf(g.rows, "workers_growth", code)}位）`);
    add("労働生産性の伸び", `${pct(r.productivity_growth)}（${rankOf(g.rows, "productivity_growth", code)}位）`);
    add(`生産性 ${g.to}年度`, `${fmt(r.productivity_level / 10, 0)}万円（${rankOf(g.rows, "productivity_level", code)}位）`);
    add("開業率 期間平均", r.startup_rate_avg == null ? "—" : `${fmt(r.startup_rate_avg)}%（${rankOf(g.rows, "startup_rate_avg", code)}位）`);
    tile.append(head, big, dl);
    box.appendChild(tile);
  });
}

// ---------- 分解ランキング ----------
function renderRank(g) {
  const node = $("rank");
  const W = widthOf(node), rowH = 17, top = 22, left = 86, right = 16;
  const rows = [...g.rows].sort((a, b) => b.gdp_growth - a.gdp_growth);
  const H = top + rows.length * rowH + 8;
  let lo = 0, hi = 0;
  for (const r of rows) {
    const parts = [r.workers_growth, r.productivity_growth];
    lo = Math.min(lo, parts.filter((v) => v < 0).reduce((a, b) => a + b, 0), r.gdp_growth);
    hi = Math.max(hi, parts.filter((v) => v > 0).reduce((a, b) => a + b, 0), r.gdp_growth);
  }
  const ticks = niceTicks(lo, hi, 6);
  lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks.at(-1));
  const x = scale(lo, hi, left, W - right);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${g.from}〜${g.to}年度の実質GDP成長の分解ランキング` });
  for (const t of ticks) {
    svgEl("line", { x1: x(t), x2: x(t), y1: top - 4, y2: H - 8, class: t === 0 ? "zero" : "grid" }, svg);
    text(svg, x(t), 12, `${t > 0 ? "+" : ""}${t}%`, { "text-anchor": "middle" });
  }
  rows.forEach((r, i) => {
    const y = top + i * rowH, cy = y + rowH / 2, bh = 10;
    const c = colorOf(r.code);
    text(svg, 22, cy + 4, `${i + 1}`, { "text-anchor": "end" });
    if (c) svgEl("rect", { x: 26, y: cy - 1.5, width: 8, height: 3, rx: 1.5, fill: c }, svg);
    text(svg, left - 6, cy + 4, shortName(r.name), { "text-anchor": "end", class: c ? "lbl-strong" : null });
    let pos = 0, neg = 0;
    for (const [v, fill] of [[r.workers_growth, "var(--part-w)"], [r.productivity_growth, "var(--part-p)"]]) {
      if (!v) continue;
      const a = v > 0 ? pos : neg, b = a + v;
      const x0 = Math.min(x(a), x(b)), w = Math.abs(x(b) - x(a));
      const gap = (v > 0 ? pos : neg) !== 0 ? 2 : 0; // 隣接セグメント間の 2px
      const adj = v > 0 ? { x: x0 + gap, w: w - gap } : { x: x0, w: w - gap };
      if (adj.w > 0.5) svgEl("rect", { x: adj.x, y: cy - bh / 2, width: adj.w, height: bh, rx: 2, fill, opacity: c || state.sel.length === 0 ? 1 : 0.78 }, svg);
      if (v > 0) pos = b; else neg = b;
    }
    svgEl("circle", { cx: x(r.gdp_growth), cy, r: 4, fill: "var(--text-primary)", stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
    const hit = svgEl("rect", { x: 0, y, width: W, height: rowH, class: "hit" }, svg);
    hover(hit, (e) => showTip(e, `${i + 1}位 ${r.name}`, [
      { label: "実質GDP成長", value: pct(r.gdp_growth) },
      { label: "就業者数", value: pct(r.workers_growth), color: "var(--part-w)" },
      { label: "労働生産性", value: pct(r.productivity_growth), color: "var(--part-p)" },
      { label: "（参考）人口", value: pct(r.pop_growth) },
    ]));
  });
  node.replaceChildren(svg);

  // 表
  const tbl = document.createElement("table");
  const head = ["順位", "都道府県", "GDP成長", "人口", "就業者", "生産性の伸び", `生産性${g.to}(千円)`, "開業率平均"];
  const tr0 = document.createElement("tr");
  for (const h of head) { const th = document.createElement("th"); th.textContent = h; tr0.appendChild(th); }
  tbl.appendChild(tr0);
  rows.forEach((r, i) => {
    const tr = document.createElement("tr");
    if (colorOf(r.code)) tr.className = "sel";
    for (const v of [i + 1, r.name, pct(r.gdp_growth), pct(r.pop_growth), pct(r.workers_growth), pct(r.productivity_growth), fmt(r.productivity_level, 0), r.startup_rate_avg == null ? "—" : fmt(r.startup_rate_avg)]) {
      const td = document.createElement("td"); td.textContent = v; tr.appendChild(td);
    }
    tbl.appendChild(tr);
  });
  $("rank-table").replaceChildren(tbl);
}

// ---------- 散布図 ----------
function pearson(xs, ys) {
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return { r: sxy / Math.sqrt(sxx * syy), slope: sxy / sxx, icpt: my - (sxy / sxx) * mx };
}
function renderScatter(g) {
  const node = $("scatter");
  const W = widthOf(node), H = Math.min(460, Math.round(W * 0.6)), m = { t: 12, r: 20, b: 40, l: 56 };
  const pts = g.rows.filter((r) => r[state.sx] != null && r[state.sy] != null);
  const xs = pts.map((r) => r[state.sx]), ys = pts.map((r) => r[state.sy]);
  const pad = (a) => { const lo = Math.min(...a), hi = Math.max(...a), p = (hi - lo) * 0.06 || 1; return [lo - p, hi + p]; };
  const [x0, x1] = pad(xs), [y0, y1] = pad(ys);
  const x = scale(x0, x1, m.l, W - m.r), y = scale(y0, y1, H - m.b, m.t);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${VARS[state.sx].label} と ${VARS[state.sy].label} の散布図` });
  for (const t of niceTicks(x0, x1, 6)) { svgEl("line", { x1: x(t), x2: x(t), y1: m.t, y2: H - m.b, class: t === 0 ? "zero" : "grid" }, svg); text(svg, x(t), H - m.b + 16, compact(t), { "text-anchor": "middle" }); }
  for (const t of niceTicks(y0, y1, 5)) { svgEl("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: t === 0 ? "zero" : "grid" }, svg); text(svg, m.l - 8, y(t) + 4, compact(t), { "text-anchor": "end" }); }
  text(svg, (m.l + W - m.r) / 2, H - 6, VARS[state.sx].label, { "text-anchor": "middle" });
  text(svg, 4, m.t - 2, VARS[state.sy].label, { "text-anchor": "start", transform: null, dy: 0 }).setAttribute("x", m.l + 4);

  const fit = pearson(xs, ys);
  svgEl("line", { x1: x(x0), y1: y(fit.icpt + fit.slope * x0), x2: x(x1), y2: y(fit.icpt + fit.slope * x1), stroke: "var(--context-strong)", "stroke-width": 1.5, "stroke-dasharray": "0" }, svg);
  $("scatter-note").textContent = `相関係数 r = ${fmt(fit.r)}（${pts.length}都道府県, ${g.from}→${g.to}年度）。点にカーソルを合わせると値を表示。`;

  const sorted = [...pts].sort((a, b) => (colorOf(a.code) ? 1 : 0) - (colorOf(b.code) ? 1 : 0));
  for (const r of sorted) {
    const c = colorOf(r.code);
    svgEl("circle", { cx: x(r[state.sx]), cy: y(r[state.sy]), r: c ? 5.5 : 4, fill: c ?? "var(--context-strong)", stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
  }
  // 選択県 + 外れ値（上下2つずつ）にラベル
  const ext = [...pts].sort((a, b) => b[state.sy] - a[state.sy]);
  const labeled = new Set([...state.sel, ext[0].code, ext[1].code, ext.at(-1).code, ext.at(-2).code]);
  for (const r of pts) {
    if (!labeled.has(r.code)) continue;
    const c = colorOf(r.code);
    const px = x(r[state.sx]), right = px < W - 80;
    text(svg, px + (right ? 8 : -8), y(r[state.sy]) + 4, shortName(r.name), { "text-anchor": right ? "start" : "end", class: c ? "lbl-strong" : null });
  }
  for (const r of pts) {
    const hit = svgEl("circle", { cx: x(r[state.sx]), cy: y(r[state.sy]), r: 12, class: "hit" }, svg);
    hover(hit, (e) => showTip(e, r.name, [
      { label: VARS[state.sx].label, value: VARS[state.sx].f(r[state.sx]) },
      { label: VARS[state.sy].label, value: VARS[state.sy].f(r[state.sy]) },
    ]));
  }
  node.replaceChildren(svg);
}

// ---------- 推移 ----------
function renderLine(data) {
  const node = $("line");
  const ind = data.indicator;
  const W = widthOf(node), H = Math.min(380, Math.round(W * 0.5)), m = { t: 14, r: 64, b: 28, l: 60 };
  const idx = state.mode === "index";
  const ser = {};
  for (const [code, pts] of Object.entries(data.series)) {
    if (!pts.length) continue;
    const base = pts[0][1];
    ser[code] = pts.map(([yr, v]) => [yr, idx ? (v / base) * 100 : v]);
  }
  const all = Object.values(ser).flat();
  if (!all.length) { node.textContent = "この期間のデータがありません"; return; }
  const yrs = [...new Set(all.map((p) => p[0]))].sort((a, b) => a - b);
  let lo = Math.min(...all.map((p) => p[1])), hi = Math.max(...all.map((p) => p[1]));
  const ticks = niceTicks(lo, hi, 5); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks.at(-1));
  const x = scale(yrs[0], yrs.at(-1), m.l, W - m.r), y = scale(lo, hi, H - m.b, m.t);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${ind.name} の推移` });
  for (const t of ticks) { svgEl("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: idx && t === 100 ? "zero" : "grid" }, svg); text(svg, m.l - 8, y(t) + 4, compact(t), { "text-anchor": "end" }); }
  const step = Math.ceil(yrs.length / Math.max(2, Math.floor((W - m.l - m.r) / 56)));
  yrs.forEach((yr, i) => { if (i % step === 0 || i === yrs.length - 1) text(svg, x(yr), H - 8, `${yr}`, { "text-anchor": "middle" }); });
  const path = (pts) => pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");
  for (const [code, pts] of Object.entries(ser)) if (!colorOf(+code)) svgEl("path", { d: path(pts), fill: "none", stroke: "var(--context)", "stroke-width": 1 }, svg);
  const ends = [];
  state.sel.forEach((code, i) => {
    const pts = ser[code];
    if (!pts) return;
    svgEl("path", { d: path(pts), fill: "none", stroke: SERIES[i], "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    const [ex, ey] = pts.at(-1);
    svgEl("circle", { cx: x(ex), cy: y(ey), r: 4, fill: SERIES[i], stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
    ends.push({ y: y(ey), name: shortName(PREFS.find((p) => p.code === code).name), x: x(ex) });
  });
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  for (const e of ends) text(svg, e.x + 8, e.y + 4, e.name, { class: "lbl-strong" });
  text(svg, m.l, m.t - 2, idx ? `指数（${yrs[0]}年度＝100）` : ind.unit);

  // クロスヘア
  const hair = svgEl("line", { y1: m.t, y2: H - m.b, stroke: "var(--axis)", "stroke-width": 1, visibility: "hidden" }, svg);
  const overlay = svgEl("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
  const at = (code, yr) => ser[code]?.find((p) => p[0] === yr)?.[1];
  const raw = (code, yr) => data.series[code]?.find((p) => p[0] === yr)?.[1];
  overlay.addEventListener("pointermove", (e) => {
    const b = svg.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * W;
    const yr = yrs.reduce((best, v) => (Math.abs(x(v) - px) < Math.abs(x(best) - px) ? v : best), yrs[0]);
    hair.setAttribute("x1", x(yr)); hair.setAttribute("x2", x(yr)); hair.setAttribute("visibility", "visible");
    const rows = state.sel.map((code, i) => ({
      label: shortName(PREFS.find((p) => p.code === code).name),
      value: idx ? `${fmt(at(code, yr), 1)}（${compact(raw(code, yr))}）` : compact(at(code, yr)),
      color: SERIES[i],
    }));
    rows.push({ label: "47都道府県の中央値", value: idx ? fmt(median(Object.keys(ser).map((c) => at(c, yr))), 1) : compact(median(Object.keys(ser).map((c) => at(c, yr)))), color: "var(--context-strong)" });
    showTip(e, `${yr}年度 ${ind.name}`, rows);
  });
  overlay.addEventListener("pointerleave", () => { hair.setAttribute("visibility", "hidden"); hideTip(); });
  node.replaceChildren(svg);
}

// ---------- 産業別 ----------
function renderSector(s) {
  const node = $("sector");
  const rows = s.rows.filter((r) => r.v_from != null && r.v_to != null).map((r) => ({ ...r, d: (r.v_to - r.v_from) / 100 })) // 億円
    .sort((a, b) => b.d - a.d);
  const tot = Object.fromEntries(s.total.map((t) => [t.year, t.v]));
  const name = PREFS.find((p) => p.code === s.pref).name;
  $("sector-note").textContent = `${name}：名目県内総生産 ${fmt(tot[s.from] / 100, 0)}億円 → ${fmt(tot[s.to] / 100, 0)}億円（${s.from}→${s.to}年度, 増減 ${fmt((tot[s.to] - tot[s.from]) / 100, 0)}億円）`;
  const W = widthOf(node), rowH = 20, left = Math.min(230, W * 0.36), right = 70, top = 22;
  const H = top + rows.length * rowH + 6;
  let lo = Math.min(0, ...rows.map((r) => r.d)), hi = Math.max(0, ...rows.map((r) => r.d));
  const ticks = niceTicks(lo, hi, 5); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks.at(-1));
  const x = scale(lo, hi, left + (lo < 0 ? 52 : 0), W - right); // 負の値ラベルの置き場
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${name} の産業別名目GDP増減` });
  for (const t of ticks) { svgEl("line", { x1: x(t), x2: x(t), y1: top - 4, y2: H - 4, class: t === 0 ? "zero" : "grid" }, svg); text(svg, x(t), 12, `${compact(t)}億`, { "text-anchor": "middle" }); }
  rows.forEach((r, i) => {
    const cy = top + i * rowH + rowH / 2;
    text(svg, left - 8, cy + 4, r.industry.replace(/計$/, ""), { "text-anchor": "end" });
    const x0 = Math.min(x(0), x(r.d)), w = Math.abs(x(r.d) - x(0));
    svgEl("rect", { x: x0, y: cy - 6, width: Math.max(w, 1), height: 12, rx: 2, fill: r.d >= 0 ? "var(--pos)" : "var(--neg)" }, svg);
    text(svg, r.d >= 0 ? x(r.d) + 6 : x(r.d) - 6, cy + 4, `${r.d >= 0 ? "+" : ""}${fmt(r.d, 0)}`, { "text-anchor": r.d >= 0 ? "start" : "end" });
    const hit = svgEl("rect", { x: 0, y: cy - rowH / 2, width: W, height: rowH, class: "hit" }, svg);
    hover(hit, (e) => showTip(e, r.industry, [
      { label: `${s.from}年度`, value: `${fmt(r.v_from / 100, 0)}億円` },
      { label: `${s.to}年度`, value: `${fmt(r.v_to / 100, 0)}億円` },
      { label: "増減", value: `${r.d >= 0 ? "+" : ""}${fmt(r.d, 0)}億円` },
      { label: "増減率", value: pct(((r.v_to / r.v_from) - 1) * 100) },
    ]));
  });
  node.replaceChildren(svg);
}

init().catch((e) => { document.querySelector(".tiles").textContent = `読み込みに失敗しました: ${e.message}`; console.error(e); });
})();
