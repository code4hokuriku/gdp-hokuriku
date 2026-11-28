# 都道府県GDP 比較（GDP Hokuriku）

47都道府県の実質県内総生産の伸びを「就業者数」と「就業者1人当たり生産額（労働生産性）」に分けて比較する Web アプリです。北陸3県（富山・石川・福井）の伸び悩みが、何によるものかを調べるために作りました。

**▶ https://code4hokuriku.github.io/gdp-hokuriku/**

![都道府県GDP 比較の画面](docs/screenshot.png)

## 機能

- 期間と比較する3県を選び、成長率・順位・生産性・開業率をタイルで比較
- 成長の分解ランキング（実質GDP成長 ＝ 就業者数の伸び ＋ 労働生産性の伸び）と表表示
- 指標を選べる散布図（相関係数と回帰直線つき）
- 指標の推移（始点＝100 の指数／実数）
- 産業別の名目GDP増減（大分類／細分類）
- 条件は URL のハッシュに保存されるので、そのまま共有できます（例: `#from=2015&to=2023&sel=16,17,18`）

サーバーは不要です。`index.html` をブラウザで直接開いても動きます。

## データ

| 出典 | 内容 | 利用条件 |
|---|---|---|
| 内閣府「[県民経済計算](https://www.esri.cao.go.jp/jp/sna/data/data_list/kenmin/files/contents/main_2023.html)」2023年度版 | 県内総生産（名目・実質）、経済活動別県内総生産、人口、就業者数、1人当たり県民所得（2011〜2023年度） | 政府標準利用規約（CC BY 4.0 互換） |
| 厚生労働省「[雇用保険事業年報](https://www.mhlw.go.jp/bunya/koyou/koyouhoken02/annual03.html)」第25表(1) | 都道府県別の新規成立・消滅・適用事業所数（2013〜2025年度） | 政府標準利用規約（CC BY 4.0 互換） |
| 北陸経済連合会「[データでみる北陸](https://hokurikudata.cloudfree.jp/)」 | 掲載データ一覧（タイトルとリンクのみ） | ●印: CC BY 4.0（©データでみる北陸）／※印: オープンデータ対象外のためリンクのみ |

### 指標の定義と注意点

- 成長率は年率 `100 × ln(終点/始点) / 年数`。この定義では GDP成長 ＝ 就業者数の伸び ＋ 労働生産性の伸び が厳密に成り立ちます。
- 労働生産性 ＝ 実質県内総生産 ÷ 県内就業者数（勤務地ベース）。労働時間は考慮していません。
- 開業率 ＝ 雇用保険の新規成立事業所数 ÷ 適用事業所数（年度平均）× 100。支店の新設を含み、雇用者のいない個人事業主は含みません。
- 実質値は連鎖方式で加法整合性がないため、産業別の増減は名目値で示しています。

## ファイル構成

| ファイル | 内容 |
|---|---|
| `index.html` `app.js` `style.css` | 画面 |
| `api.js` | ブラウザ内で集計する API（`/api/growth` などのパスで呼び出す） |
| `data.js` | 画面用データ（自動生成） |
| `data/hokuriku.db` | 全データの SQLite（指標の単位・出典・注意点つき） |
| `data/*.csv` | 県×年度のパネル、産業別GDP、成長の分解結果 |

## データの更新

```sh
./fetch_data.sh                    # 元データを raw/ にダウンロード
pip install -r requirements.txt
python build_dataset.py            # → data/pref_panel.csv
python build_sector.py             # → data/pref_sector_gdp.csv
python build_db.py                 # → data/hokuriku.db
deno task build                    # → data.js
deno task test
deno task serve                    # → http://localhost:8000/
```

分析用スクリプト `analyze.py` と `decompose.py` は、相関分析と成長の分解の結果を出力します。

## ライセンス

ソースコードは [MIT License](LICENSE) です。

データ（`data/`、`data.js`）は各出典の利用条件に従います（上の「データ」の表を参照）。利用する際は、出典（例：「出典：内閣府「県民経済計算」」「出典：厚生労働省「雇用保険事業年報」」）を明記してください。
