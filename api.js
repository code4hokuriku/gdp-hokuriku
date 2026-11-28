// ブラウザ内 API（旧 server.ts と同じ入出力）。data.js が定義する globalThis.GDP_DATA を使う。
// 使い方: const api = createGdpApi(GDP_DATA); api.query("/api/growth?from=2011&to=2023") → Promise<object>
// file:// でも動くよう ES module ではなく通常スクリプトとしてグローバルに公開する。
(() => {
class BadRequest extends Error {}

function createApi(D) {
  const indicatorIds = new Set(D.indicators.map((i) => i.id));
  const { min: YEAR_MIN, max: YEAR_MAX } = D.years;
  const int = (v, def, lo, hi, name) => {
    if (v === null || v === "") return def;
    const n = Number(v);
    if (!Number.isInteger(n) || n < lo || n > hi) throw new BadRequest(`${name} は ${lo}〜${hi} の整数`);
    return n;
  };
  const valueAt = (ind, code, year) => D.obs[ind]?.[code]?.find((p) => p[0] === year)?.[1];

  function series(q) {
    const ind = q.get("indicator") ?? "gdp_real";
    if (!indicatorIds.has(ind)) throw new BadRequest("indicator が不正です");
    const from = int(q.get("from"), 2000, 1900, 2100, "from");
    const to = int(q.get("to"), 2100, 1900, 2100, "to");
    const out = {};
    for (const [code, pts] of Object.entries(D.obs[ind] ?? {})) {
      const s = pts.filter(([y]) => y >= from && y <= to);
      if (s.length) out[code] = s;
    }
    return { indicator: D.indicators.find((i) => i.id === ind), series: out };
  }

  // 年率 = 100·ln(終点/始点)/年数。gdp_growth = workers_growth + productivity_growth が厳密に成り立つ。
  function growth(q) {
    const from = int(q.get("from"), YEAR_MIN, YEAR_MIN, YEAR_MAX - 1, "from");
    const to = int(q.get("to"), YEAR_MAX, from + 1, YEAR_MAX, "to");
    const g = (id, c) => (100 * Math.log(valueAt(id, c, to) / valueAt(id, c, from))) / (to - from);
    const rows = D.prefectures.map((p) => {
      const c = p.code;
      const st = (D.obs.startup_rate?.[c] ?? []).filter(([y]) => y >= from && y <= to).map((x) => x[1]);
      return {
        code: c, name: p.name, region_id: p.region_id, is_hokuriku: p.is_hokuriku,
        gdp_growth: g("gdp_real", c),
        pop_growth: g("population", c),
        workers_growth: g("workers", c),
        productivity_growth: g("gdp_real_per_worker", c),
        per_capita_growth: g("gdp_real_per_capita", c),
        employment_ratio_change: g("workers", c) - g("population", c),
        productivity_level: valueAt("gdp_real_per_worker", c, to),
        income_per_capita: valueAt("income_per_capita", c, to),
        startup_rate_avg: st.length ? st.reduce((a, b) => a + b, 0) / st.length : null,
      };
    });
    return { from, to, method: "年率 = 100·ln(終点/始点)/(年数)。gdp_growth = workers_growth + productivity_growth", rows };
  }

  const TOTALS = new Set(["小計", "県内総生産", "輸入品に課される税・関税", "（控除）総資本形成に係る消費税"]);
  function sectors(q) {
    const pref = int(q.get("pref"), 16, 1, 47, "pref");
    const from = int(q.get("from"), YEAR_MIN, YEAR_MIN, YEAR_MAX - 1, "from");
    const to = int(q.get("to"), YEAR_MAX, from + 1, YEAR_MAX, "to");
    const level = q.get("level") === "detail" ? "detail" : "top";
    const S = D.sector, grid = S.values[pref], fi = S.years.indexOf(from), ti = S.years.indexOf(to);
    const rows = [];
    let total = [];
    D.industries.forEach((ind, k) => {
      const v_from = grid[k][fi], v_to = grid[k][ti];
      if (ind.name === "県内総生産") total = [{ year: from, v: v_from }, { year: to, v: v_to }];
      const keep = level === "top" ? ind.parent === null && !TOTALS.has(ind.name) : ind.is_total === 0;
      if (keep && (v_from !== null || v_to !== null)) {
        rows.push({ industry: ind.name, parent: ind.parent, sort_order: ind.sort_order, v_from, v_to });
      }
    });
    return { pref, from, to, kind: "nominal", unit: S.unit, total, rows };
  }

  const routes = {
    "/api/meta": () => ({ meta: D.meta, sources: D.sources, years: D.years, regions: D.regions }),
    "/api/prefectures": () => D.prefectures,
    "/api/indicators": () => D.indicators,
    "/api/series": series,
    "/api/growth": growth,
    "/api/sectors": sectors,
    "/api/catalog": () => D.catalog,
  };

  // 同期版（テスト用）と Promise 版
  function call(path) {
    const u = new URL(path, "http://local");
    const route = routes[u.pathname];
    if (!route) throw new BadRequest(`unknown endpoint: ${u.pathname}`);
    return route(u.searchParams);
  }
  const cache = new Map();
  const query = (path) => {
    if (!cache.has(path)) cache.set(path, Promise.resolve().then(() => call(path)));
    return cache.get(path);
  };
  return { call, query, endpoints: Object.keys(routes) };
}

globalThis.createGdpApi = createApi;
globalThis.GdpBadRequest = BadRequest;
})();
