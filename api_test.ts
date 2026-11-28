import { assert, assertAlmostEquals, assertEquals, assertThrows } from "@std/assert";
await import("./data.js");
await import("./api.js");
// deno-lint-ignore no-explicit-any
const G = globalThis as any;
const api = G.createGdpApi(G.GDP_DATA);
const get = (p: string) => api.call(p);

Deno.test("growth: 47県, GDP成長 = 就業者 + 生産性", () => {
  const body = get("/api/growth?from=2011&to=2023");
  assertEquals(body.rows.length, 47);
  for (const r of body.rows) assertAlmostEquals(r.gdp_growth, r.workers_growth + r.productivity_growth, 1e-9);
  assertAlmostEquals(body.rows.find((r: { code: number }) => r.code === 16).gdp_growth, 0.55, 0.01); // decompose.py と一致
});

Deno.test("series: 北陸3県の実質GDPが 2011..2023 の13年分", () => {
  const body = get("/api/series?indicator=gdp_real");
  for (const c of [16, 17, 18]) assertEquals(body.series[c].length, 13);
});

Deno.test("sectors: 大分類の合計 ≒ 県内総生産（名目）", () => {
  const body = get("/api/sectors?pref=17&from=2011&to=2023");
  const sum = body.rows.reduce((a: number, r: { v_to: number }) => a + r.v_to, 0);
  const total = body.total.find((t: { year: number }) => t.year === 2023).v;
  assert(Math.abs(sum - total) / total < 0.02, `sum=${sum} total=${total}`);
});

Deno.test("不正な入力は BadRequest", () => {
  for (const p of ["/api/series?indicator=drop_table", "/api/growth?from=2023&to=2011", "/api/sectors?pref=99", "/api/nope"]) {
    assertThrows(() => get(p), G.GdpBadRequest);
  }
});

Deno.test("catalog: ※項目は is_open=0", () => {
  const body = get("/api/catalog");
  assertEquals(body.length, 54);
  assert(body.some((r: { is_open: number; title: string }) => r.is_open === 0 && r.title.includes("新幹線")));
});
