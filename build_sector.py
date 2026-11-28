"""経済活動別 県内総生産（実質・連鎖, 2015年基準）を 47県×年度×産業 の縦持ちに変換"""
import re, openpyxl, pandas as pd
out = []
for fn, kind in [('raw/cao/syuyo2.xlsx', 'real'), ('raw/cao/syuyo1.xlsx', 'nominal')]:
    wb = openpyxl.load_workbook(fn, data_only=True)
    for ws in wb.worksheets:
        year = int(re.match(r'(\d{4})', ws.title)[1])
        rows = list(ws.iter_rows(values_only=True))
        h4 = next(r for r in rows if r and '製造業' in [v for v in r if isinstance(v, str)])
        i4 = rows.index(h4); h5 = rows[i4 + 1]
        cols = {}
        for j in range(len(h4)):
            top = h4[j]; sub = h5[j]
            if top: cols[j] = re.sub(r'\s', '', top) + '計' if (j + 1 < len(h5) and h5[j + 1] and not sub) else re.sub(r'\s', '', top)
            if sub: cols[j] = re.sub(r'\s', '', sub)
        for r in rows[i4 + 2:]:
            for k, v in enumerate(r[:4]):
                if isinstance(v, str) and re.fullmatch(r'\d\d', v) and 1 <= int(v) <= 47:
                    for j, name in cols.items():
                        val = r[j]
                        if isinstance(val, (int, float)):
                            out.append((int(v), r[k + 1], year, kind, name, val))
                    break
df = pd.DataFrame(out, columns=['code', 'pref', 'year', 'kind', 'industry', 'value_mil'])
df.to_csv('data/pref_sector_gdp.csv', index=False, encoding='utf-8-sig')
print(df.shape, sorted(df.industry.unique()))
