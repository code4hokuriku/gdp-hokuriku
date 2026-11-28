"""47都道府県 × 年度 のクロス分析用データセットを作る。
出典: 内閣府「県民経済計算」(2015年基準, 2011-2023年度), 厚労省「雇用保険事業年報」第25表(1)
"""
import glob, re, openpyxl, pandas as pd

def cao(path, name):
    ws = openpyxl.load_workbook(path, data_only=True)['実数']
    rows = list(ws.iter_rows(values_only=True))
    hdr = next(r for r in rows if r and 2011 in r)
    years = [(i, v) for i, v in enumerate(hdr) if isinstance(v, int)]
    out = []
    for r in rows:
        code = r[0] if r[0] is not None else None
        if isinstance(code, str) and re.fullmatch(r'\d\d', code) and 1 <= int(code) <= 47:
            for i, y in years:
                out.append((int(code), r[1], y, r[i]))
    return pd.DataFrame(out, columns=['code', 'pref', 'year', name])

frames = [cao('raw/cao/soukatu1.xlsx', 'gdp_nominal_mil'),
          cao('raw/cao/soukatu2.xlsx', 'gdp_real_mil'),
          cao('raw/cao/soukatu7.xlsx', 'income_per_capita_thou'),
          cao('raw/cao/soukatu9.xlsx', 'population'),
          cao('raw/cao/soukatu10.xlsx', 'workers')]
df = frames[0]
for f in frames[1:]:
    df = df.merge(f.drop(columns='pref'), on=['code', 'year'])

# 開業・廃業（雇用保険）
names = df.drop_duplicates('code').set_index('code')['pref'].str.replace('[都府県]$', '', regex=True)
names[1] = '北海道'
era = {'h': 1988, 'r': 2018}
rec = []
for p in sorted(glob.glob('raw/mhlw/*-025.xls*')):
    m = re.search(r'([hr])(\d\d)-025', p)
    fy = era[m[1]] + int(m[2])
    ws = openpyxl.load_workbook(p, data_only=True).worksheets[0] if p.endswith('xlsx') else None
    if ws is None:
        continue
    for r in ws.iter_rows(values_only=True):
        cells = [c for c in r if c is not None]
        if len(cells) >= 4 and isinstance(cells[0], str):
            nm = re.sub(r'\s|　', '', cells[0])
            for code, n in names.items():
                if nm == n:
                    rec.append((code, fy, cells[1], cells[2], cells[3]))
mh = pd.DataFrame(rec, columns=['code', 'year', 'estab_new', 'estab_closed', 'estab_total'])
mh = mh.drop_duplicates(['code', 'year'])
mh['startup_rate'] = mh.estab_new / mh.estab_total * 100
mh['closure_rate'] = mh.estab_closed / mh.estab_total * 100
df = df.merge(mh, on=['code', 'year'], how='outer')
df['pref'] = df.groupby('code')['pref'].transform('first')
df['gdp_real_per_capita_thou'] = df.gdp_real_mil / df.population * 1000
df['gdp_real_per_worker_thou'] = df.gdp_real_mil / df.workers * 1000
df['hokuriku'] = df.code.isin([16, 17, 18])
df = df.sort_values(['code', 'year'])
df.to_csv('data/pref_panel.csv', index=False, encoding='utf-8-sig')
print(df.shape, df.year.min(), df.year.max())
print(df[df.code == 16].to_string())
