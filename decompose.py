"""実質GDP成長 = 就業者数の伸び + 就業者1人当たり実質GDP(労働生産性)の伸び  (対数分解, 2011->2023)"""
import pandas as pd, numpy as np
df = pd.read_csv('data/pref_panel.csv'); df = df[df.year <= 2023]
w = df.pivot(index='pref', columns='year')
a, b, n = 2011, 2023, 12
L = lambda c: np.log(w[c][b] / w[c][a]) / n * 100
s = pd.DataFrame({'GDP成長': L('gdp_real_mil'), '人口': L('population'), '就業者': L('workers'),
                  '生産性': L('gdp_real_per_worker_thou')})
s['就業率変化'] = s['就業者'] - s['人口']
s['生産性水準2023(万円)'] = w['gdp_real_per_worker_thou'][2023] / 10
s['就業者/人口2023'] = w['workers'][2023] / w['population'][2023]
s['GDP順位'] = s['GDP成長'].rank(ascending=False).astype(int)
s['生産性伸び順位'] = s['生産性'].rank(ascending=False).astype(int)
s['生産性水準順位'] = s['生産性水準2023(万円)'].rank(ascending=False).astype(int)
s['就業者伸び順位'] = s['就業者'].rank(ascending=False).astype(int)
s.round(3).to_csv('data/decompose_2011_2023.csv', encoding='utf-8-sig')
pd.set_option('display.width', 220)
print(s.sort_values('GDP成長', ascending=False).round(2).to_string())
print('\n分散分解: var(GDP)=', round(s['GDP成長'].var(), 3), ' cov(GDP,就業者)=', round(np.cov(s['GDP成長'], s['就業者'])[0,1], 3), ' cov(GDP,生産性)=', round(np.cov(s['GDP成長'], s['生産性'])[0,1], 3))
print('相関 GDP vs 就業者', round(s['GDP成長'].corr(s['就業者']), 2), ' GDP vs 生産性', round(s['GDP成長'].corr(s['生産性']), 2), ' 就業者 vs 人口', round(s['就業者'].corr(s['人口']), 2))
