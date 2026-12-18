# 海外版・調査引き継ぎ（2026-12-18）

## 目的
日本版の12頭・最大4世代・3難易度を北米／欧州／豪州・NZで成立させる。現行の本番サイト、ランキング、計測、ハブは変更しない。

## 前回実績（2026-12-16）
各100頭の機械調査：北米／欧州／豪州・NZの生年・父母は99/92/93、3世代血統表は95/90/56、成績は99/90/91、写真候補は63/53/39。主要勝ち鞍の抽出は0件であり、データがないという意味ではない。
[初回実行](https://github.com/hanagemaru/-family-tree-game/actions/runs/49790982490)

## 今回の実装
- `research/audit-international-v2.py`：既存の手動候補＋競走馬の調教国カテゴリから各500頭を目標に抽出。英語版Wikipediaの事実情報、WikidataのQID・P22/P25・P569・P18、Commons個別ライセンスメタデータを扱う。記事の生年・父母と矛盾するデータや不適切な親子生年差を除外。写真は確認候補のみで、原本・同一馬確認前には表示しない。
- `research/test-international-generator.mjs`：実際のv7生成器、手札・配置、盤面・関係線による180問（地域、難易度ごと20問）の生成・完走を検証。60日英語版Wikipedia閲覧数は短期知名度の暫定代理指標（v7テスト用アダプタ）。現地の認知率や正式な年間閲覧数・G1勝利数は未評価。
- `research/international-preview/`：英語版試作（地域選択、3難易度、既存コアの配置・時間・ペナルティ・ヒント・自動配置、簡易プロフィール）。本番UIの完全翻訳・ドラッグ操作・保存・ランキング・SNS共有・広告はまだ未実装。写真は表示しない。
- `research/build-international-preview.mjs`：実際に完走でき、重なりや点線の残存がない問題のみ試作に採用。
- `research/smoke-international-preview.mjs`：モバイル390pxとデスクトップ1280px幅の実ブラウザ完走テスト。
- 独立プレビューWorkerは `wrangler.international-preview.json`。本番ルート・D1・広告なし、noindex。

## 実行状況と確認先
- [拡大・生成テスト](https://github.com/hanagemaru/-family-tree-game/actions/runs/50302561584)
- [独立プレビュー](https://github.com/hanagemaru/-family-tree-game/actions/runs/50303439937)：前者が成功した場合だけ、結果を取得・ビルド・ブラウザテストしてWorkers.devに公開。どちらかが失敗したら公開しない。
- 結果はActions artifactの `summary.json`, `generator-summary.json`, `roots.json`, `horses.json`, `photo-candidates.json`, `conflicts.json`, `errors.json`。
- 実行終了後にログ・成果物を確認し、各地域の実収録数、血統・成績・勝ち鞍・写真候補の取得率、ゲーム生成成功率、難易度・年代目標達成率を報告する。500頭は目標であり確定頭数ではない。

## リリース前に必要
現地競馬ファンの知名度を反映する指標の取得・調整、同名馬や種牡馬の名寄せの個別確認、写真原本と作者・ライセンス条件の見直し、主要勝ち鞍やプロフィールの事実照合、地域ごとの偏り・不足データ改善、現行UIへの正式な英語対応、地域別保存・ランキング・OGP、出典ページ、公開前テスト。前回と今回の母集団と判定方法は異なるため単純比較しない。広告を付ける前に素材の利用条件・サイトポリシーを確認。
