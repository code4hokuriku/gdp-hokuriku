import pandas as pd, numpy as np
df = pd.read_csv('data/pref_panel.csv')
w = df.pivot(index='pref', columns='year')
def cagr(col, a, b): return ((w[col][b] / w[col][a]) ** (1/(b-a)) - 1) * 100
s = pd.DataFrame({
 'gdp_g_11_23': cagr('gdp_real_mil', 2011, 2023),
 'gdp_g_15_23': cagr('gdp_real_mil', 2015, 2023),
 'pop_g_11_23': cagr('population', 2011, 2023),
 'pc_g_11_23': cagr('gdp_real_per_capita_thou', 2011, 2023),
 'pw_g_11_23': cagr('gdp_real_per_worker_thou', 2011, 2023),
 'wk_g_11_23': cagr('workers', 2011, 2023),
 'startup_13_17': w['startup_rate'][[2013,2014,2015,2016,2017]].mean(axis=1),
 'startup_13_23': w['startup_rate'][list(range(2013,2024))].mean(axis=1),
 'gdp_g_17_23': cagr('gdp_real_mil', 2017, 2023),
 'pc_g_17_23': cagr('gdp_real_per_capita_thou', 2017, 2023),
 'pop_g_17_23': cagr('population', 2017, 2023),
 'pc_level_23': w['gdp_real_per_capita_thou'][2023],
})
s.round(3).to_csv('data/pref_summary.csv', encoding='utf-8-sig')
pd.set_option('display.width', 200)
print('== 実質GDP 年率成長 2011->2023 上位/下位 ==')
r = s.sort_values('gdp_g_11_23', ascending=False)[['gdp_g_11_23','pop_g_11_23','pc_g_11_23','startup_13_23']].round(2)
r['rank'] = range(1, 48)
print(r.head(12)); print(r.tail(8)); print(r.loc[['富山県','石川県','福井県']])
print('GDPが増えた県数', (s.gdp_g_11_23 > 0).sum(), '/47')
print('\n== 相関 ==')
print('GDP成長 vs 人口成長 r=', round(s.gdp_g_11_23.corr(s.pop_g_11_23), 3))
print('1人当たり成長 vs 人口成長 r=', round(s.pc_g_11_23.corr(s.pop_g_11_23), 3))
b = np.polyfit(s.pop_g_11_23, s.gdp_g_11_23, 1); print('GDP成長 = %.2f*人口成長 + %.2f' % tuple(b))
print('開業率(13-17) vs GDP成長(17-23) r=', round(s.startup_13_17.corr(s.gdp_g_17_23), 3))
print('開業率(13-17) vs 1人当たり成長(17-23) r=', round(s.startup_13_17.corr(s.pc_g_17_23), 3))
print('開業率(13-17) vs 人口成長(17-23) r=', round(s.startup_13_17.corr(s.pop_g_17_23), 3))
print('開業率 vs 1人当たりGDP水準 r=', round(s.startup_13_23.corr(s.pc_level_23), 3))
# 偏回帰: GDP成長 ~ 開業率 + 人口成長
X = np.column_stack([np.ones(47), s.startup_13_17, s.pop_g_17_23]); y = s.gdp_g_17_23.values
beta, res, *_ = np.linalg.lstsq(X, y, rcond=None)
e = y - X @ beta; sig2 = e @ e / (47-3); se = np.sqrt(np.diag(sig2*np.linalg.inv(X.T@X)))
print('OLS GDP成長17-23 ~ 開業率13-17 + 人口成長17-23:', dict(zip(['const','startup','pop'], zip(beta.round(3), (beta/se).round(2)))))
for ex in [['東京都'], ['東京都','沖縄県']]:
    t = s.drop(ex); print('除外', ex, '開業率 vs GDP成長17-23 r=', round(t.startup_13_17.corr(t.gdp_g_17_23), 3), ' vs 1人当たり r=', round(t.startup_13_17.corr(t.pc_g_17_23), 3))
print('\n開業率ランキング(13-23平均) 北陸:', s.startup_13_23.rank(ascending=False).loc[['富山県','石川県','福井県']].tolist())
print(s.sort_values('startup_13_23', ascending=False)[['startup_13_23','gdp_g_11_23','pc_g_11_23']].round(2).head(8))
