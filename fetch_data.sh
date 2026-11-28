#!/bin/sh
# 元データを raw/ にダウンロードする（raw/ は Git 管理外）
set -eu
cd "$(dirname "$0")"
mkdir -p raw/cao raw/mhlw

# 内閣府「県民経済計算」2023年度版（2011〜2023年度）
CAO=https://www.esri.cao.go.jp/jp/sna/data/data_list/kenmin/files/contents/tables/2023
for f in soukatu1 soukatu2 soukatu7 soukatu9 soukatu10 syuyo1 syuyo2; do
  curl -fsS -o "raw/cao/$f.xlsx" "$CAO/$f.xlsx"
done

# 厚生労働省「雇用保険事業年報」第25表（都道府県労働局別 適用状況）
MHLW=https://www.mhlw.go.jp/bunya/koyou/koyouhoken02/xls
for y in h25 h26 h27 h28 h29 h30 r01 r02 r03 r04 r05 r06 r07; do
  curl -fsS -o "raw/mhlw/$y-025.xlsx" "$MHLW/$y-025.xlsx"
done

# 「データでみる北陸」掲載データ一覧（タイトルとリンクのみ使用）
curl -fsS -o raw/posts_full.json \
  "https://hokurikudata.cloudfree.jp/wp-json/wp/v2/posts?per_page=100&_fields=id,title,link,content"
echo done
