"""集めたデータを Web 分析アプリ向けの SQLite (data/hokuriku.db) にまとめる。

前提: build_dataset.py / build_sector.py を先に実行して data/*.csv を作っておくこと。

設計方針
- 観測値は縦持ち (observations: 県×年度×指標) にし、指標の単位・出典・注意点は indicators に持たせる。
  → アプリ側は指標 ID を選ぶだけで汎用的にグラフ化でき、出典表記も自動で出せる。
- 公開可否 (license / redistributable) を sources と site_datasets に持たせ、
  「データでみる北陸」の ※ 付き項目 (オープンデータ対象外) は値を格納せずリンクのみにする。
"""
import json, sqlite3, datetime, os
import pandas as pd

DB = 'data/hokuriku.db'
if os.path.exists(DB):
    os.remove(DB)
con = sqlite3.connect(DB)
con.executescript("""
PRAGMA foreign_keys = ON;
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE sources (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, publisher TEXT NOT NULL, url TEXT NOT NULL,
  license TEXT NOT NULL, credit TEXT NOT NULL, redistributable INTEGER NOT NULL, notes TEXT);
CREATE TABLE regions (id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE prefectures (
  code INTEGER PRIMARY KEY, name TEXT NOT NULL, short_name TEXT NOT NULL,
  region_id TEXT NOT NULL REFERENCES regions(id), is_hokuriku INTEGER NOT NULL);
CREATE TABLE indicators (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, category TEXT NOT NULL,
  source_id TEXT REFERENCES sources(id), derived_from TEXT, notes TEXT);
CREATE TABLE observations (
  pref_code INTEGER NOT NULL REFERENCES prefectures(code), year INTEGER NOT NULL,
  indicator_id TEXT NOT NULL REFERENCES indicators(id), value REAL NOT NULL,
  PRIMARY KEY (pref_code, year, indicator_id));
CREATE INDEX obs_ind_year ON observations(indicator_id, year);
CREATE TABLE industries (
  name TEXT PRIMARY KEY, parent TEXT, sort_order INTEGER NOT NULL, is_total INTEGER NOT NULL);
CREATE TABLE sector_gdp (
  pref_code INTEGER NOT NULL REFERENCES prefectures(code), year INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('nominal','real')),
  industry TEXT NOT NULL REFERENCES industries(name), value_mil_yen REAL NOT NULL,
  PRIMARY KEY (pref_code, year, kind, industry));
CREATE TABLE site_datasets (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, category_no INTEGER, is_open INTEGER NOT NULL,
  license TEXT NOT NULL, page_url TEXT, xlsx_url TEXT, pdf_url TEXT);
""")

today = datetime.date.today().isoformat()
con.executemany('INSERT INTO meta VALUES (?,?)', [
    ('built_at', today),
    ('cao_vintage', '県民経済計算 2023年度版（2011〜2023年度, 2015年(平成27年)基準）'),
    ('mhlw_vintage', '雇用保険事業年報 第25表(1) 2013〜2025年度'),
    ('schema_version', '1'),
])

GOV = '公共データ利用規約（第1.0版）/ 政府標準利用規約2.0（CC BY 4.0 互換）'
con.executemany('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', [
    ('cao_kenmin', '県民経済計算', '内閣府 経済社会総合研究所',
     'https://www.esri.cao.go.jp/jp/sna/data/data_list/kenmin/files/contents/main_2023.html',
     GOV, '出典：内閣府「県民経済計算」', 1,
     '実質値は連鎖方式（平成27暦年連鎖価格）。産業別の実質値は加法整合性がない（合計と一致しない）。'),
    ('mhlw_koyouhoken', '雇用保険事業年報 III 都道府県労働局別の状況 第25表(1)', '厚生労働省',
     'https://www.mhlw.go.jp/bunya/koyou/koyouhoken02/annual03.html',
     GOV, '出典：厚生労働省「雇用保険事業年報」', 1,
     '事業所単位。支店の新設も開業に含み、雇用者のいない個人事業主は含まない。'),
    ('derived', '本DBでの加工値', '（本プロジェクト）', '', '加工元の出典に従う',
     '各出典をもとに加工して作成', 1, '計算式は indicators.derived_from を参照'),
    ('hokurikudata', 'データでみる北陸', '北陸経済連合会', 'https://hokurikudata.cloudfree.jp/',
     '●印: CC BY 4.0 / ※印: オープンデータ対象外', '©データでみる北陸', 0,
     '※印の項目は再配布不可のためリンクのみ保持。●印も各図表の注釈を確認のこと。'),
])

regions = {'hokkaido_tohoku': '北海道・東北', 'kanto': '関東', 'hokuriku': '北陸',
           'chubu': '中部（北陸以外）', 'kinki': '近畿', 'chugoku': '中国', 'shikoku': '四国',
           'kyushu_okinawa': '九州・沖縄'}
con.executemany('INSERT INTO regions VALUES (?,?)', regions.items())

def region(c):
    if c <= 7: return 'hokkaido_tohoku'
    if c <= 14: return 'kanto'
    if c in (16, 17, 18): return 'hokuriku'
    if c in (15, 19, 20, 21, 22, 23): return 'chubu'
    if c <= 30: return 'kinki'
    if c <= 35: return 'chugoku'
    if c <= 39: return 'shikoku'
    return 'kyushu_okinawa'

panel = pd.read_csv('data/pref_panel.csv')
prefs = panel.drop_duplicates('code')[['code', 'pref']].dropna()
con.executemany('INSERT INTO prefectures VALUES (?,?,?,?,?)', [
    (int(c), n, n if n == '北海道' else n[:-1], region(int(c)), int(c in (16, 17, 18)))
    for c, n in prefs.itertuples(index=False)])

IND = [  # id, csv列, 名称, 単位, 分類, 出典, 加工式, 注意
    ('gdp_nominal', 'gdp_nominal_mil', '県内総生産（名目）', '百万円', 'GDP', 'cao_kenmin', None, None),
    ('gdp_real', 'gdp_real_mil', '県内総生産（実質・連鎖方式）', '百万円（平成27暦年連鎖価格）', 'GDP', 'cao_kenmin', None, None),
    ('income_per_capita', 'income_per_capita_thou', '1人当たり県民所得', '千円', '所得', 'cao_kenmin', None, None),
    ('population', 'population', '総人口', '人', '人口・労働', 'cao_kenmin', None, '県民経済計算の総人口（10月1日）'),
    ('workers', 'workers', '県内就業者数', '人', '人口・労働', 'cao_kenmin', None, '勤務地ベース。パート等を含む人数で労働時間は未調整'),
    ('estab_new', 'estab_new', '雇用保険 新規成立事業所数', '所', '開廃業', 'mhlw_koyouhoken', None, None),
    ('estab_closed', 'estab_closed', '雇用保険 消滅事業所数', '所', '開廃業', 'mhlw_koyouhoken', None, None),
    ('estab_total', 'estab_total', '雇用保険 適用事業所数（年度平均）', '所', '開廃業', 'mhlw_koyouhoken', None, None),
    ('startup_rate', 'startup_rate', '開業率', '%', '開廃業', 'derived', 'estab_new / estab_total * 100',
     '分母は当年度の適用事業所数（年度平均）。中小企業白書の定義（前年度末）とは僅かに異なる'),
    ('closure_rate', 'closure_rate', '廃業率', '%', '開廃業', 'derived', 'estab_closed / estab_total * 100', None),
    ('gdp_real_per_capita', 'gdp_real_per_capita_thou', '1人当たり実質県内総生産', '千円', 'GDP', 'derived', 'gdp_real / population * 1000', None),
    ('gdp_real_per_worker', 'gdp_real_per_worker_thou', '就業者1人当たり実質県内総生産（労働生産性）', '千円', 'GDP', 'derived', 'gdp_real / workers * 1000',
     '労働時間未調整'),
]
con.executemany('INSERT INTO indicators VALUES (?,?,?,?,?,?,?)',
                [(i, n, u, c, s, d, nt) for i, _, n, u, c, s, d, nt in IND])
rows = []
for i, col, *_ in IND:
    sub = panel[['code', 'year', col]].dropna()
    rows += [(int(c), int(y), i, float(v)) for c, y, v in sub.itertuples(index=False)]
# 就業率は派生で追加
con.execute("INSERT INTO indicators VALUES ('employment_ratio','就業者数／総人口','比率','人口・労働','derived','workers / population','勤務地ベースのため通勤流出入の影響を受ける')")
sub = panel.dropna(subset=['workers', 'population'])
rows += [(int(r.code), int(r.year), 'employment_ratio', r.workers / r.population) for r in sub.itertuples()]
con.executemany('INSERT INTO observations VALUES (?,?,?,?)', rows)

# 産業
sec = pd.read_csv('data/pref_sector_gdp.csv')
sec = sec[~sec.industry.isin(['参考', '開差'])]
PARENT = {'農業': '農林水産業計', '林業': '農林水産業計', '水産業': '農林水産業計',
          '電気業': '電気・ガス・水道・廃棄物処理業計', 'ガス・水道・廃棄物処理業': '電気・ガス・水道・廃棄物処理業計',
          '卸売業': '卸売・小売業計', '小売業': '卸売・小売業計',
          '通信・放送業': '情報通信業計', '情報サービス・映像音声文字情報制作業': '情報通信業計',
          '住宅賃貸業': '不動産業計', 'その他の不動産業': '不動産業計'}
MFG = ['食料品', '繊維製品', 'パルプ・紙・紙加工品', '化学', '石油・石炭製品', '窯業・土石製品', '一次金属', '金属製品',
       'はん用・生産用・業務用機械', '電子部品・デバイス', '電気機械', '情報・通信機器', '輸送用機械', '印刷業', 'その他の製造業']
PARENT.update({m: '製造業計' for m in MFG})
TOTALS = {'小計', '県内総生産', '輸入品に課される税・関税', '（控除）総資本形成に係る消費税'}
order = list(dict.fromkeys(sec.sort_values(['code', 'year']).industry))  # 出現順 ≒ 表の列順
con.executemany('INSERT INTO industries VALUES (?,?,?,?)',
                [(n, PARENT.get(n), k, int(n in TOTALS or n.endswith('計'))) for k, n in enumerate(order)])
con.executemany('INSERT INTO sector_gdp VALUES (?,?,?,?,?)',
                [(int(r.code), int(r.year), r.kind, r.industry, float(r.value_mil)) for r in sec.itertuples()])

# 「データでみる北陸」カタログ（値は入れない）
import re, html
full = json.load(open('raw/posts_full.json'))
cat = []
for p in full:
    t = html.unescape(p['title']['rendered']).strip()
    is_open = 0 if t.startswith('※') else 1
    m = re.search(r'([０-９0-9]+)(?:[－-][０-９0-9]+)+', t)
    num = m[0].translate(str.maketrans('０１２３４５６７８９－', '0123456789-')) if m else t
    files = re.findall(r'https?://[^"\']+\.(?:xlsx|pdf)', p['content']['rendered'])
    x = next((f for f in files if f.endswith('xlsx')), None)
    pdf = next((f for f in files if f.endswith('pdf')), None)
    cat.append((num, re.sub(r'^[●※]\s*', '', t), int(num.split('-')[0]) if num[0].isdigit() else None,
                is_open, 'CC BY 4.0（©データでみる北陸）' if is_open else 'オープンデータ対象外（再配布不可）',
                p['link'], x, pdf))
con.executemany('INSERT INTO site_datasets VALUES (?,?,?,?,?,?,?,?)', cat)

# 便利ビュー
con.executescript("""
CREATE VIEW v_panel AS
SELECT p.code, p.name AS pref, p.region_id, p.is_hokuriku, o.year,
  MAX(CASE WHEN indicator_id='gdp_real' THEN value END) AS gdp_real,
  MAX(CASE WHEN indicator_id='gdp_nominal' THEN value END) AS gdp_nominal,
  MAX(CASE WHEN indicator_id='population' THEN value END) AS population,
  MAX(CASE WHEN indicator_id='workers' THEN value END) AS workers,
  MAX(CASE WHEN indicator_id='gdp_real_per_worker' THEN value END) AS productivity,
  MAX(CASE WHEN indicator_id='income_per_capita' THEN value END) AS income_per_capita,
  MAX(CASE WHEN indicator_id='startup_rate' THEN value END) AS startup_rate,
  MAX(CASE WHEN indicator_id='closure_rate' THEN value END) AS closure_rate
FROM observations o JOIN prefectures p ON p.code=o.pref_code
GROUP BY p.code, o.year;

""")
con.commit()
for t in ['prefectures', 'indicators', 'observations', 'industries', 'sector_gdp', 'site_datasets']:
    print(t, con.execute(f'SELECT count(*) FROM {t}').fetchone()[0])
con.close()
