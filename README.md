# 旅遊英文（長灘島情境）

用旅行時真的會遇到的場面練英文的聽、說、讀。手機和電腦都能用，可以加到主畫面、離線開啟。

網址：https://bnn00023.github.io/travel-english-app/

## 怎麼練

每個單元有六關，由易到難：

| 關卡 | 做什麼 |
|---|---|
| 單字卡 | 聽發音，看音節切分與重音，跟著唸；每個字附英文解釋、字的由來、跟相近字的比較與例句 |
| 萬用句型 | 把單字放進句型，變成一句話 |
| 聽對方說 | 先聽，再選出對方的意思，接著做填空聽寫 |
| 你來回答 | 看中文情境，先說短句版，再挑戰完整版 |
| 對話扮演 | 照劇本跟對方一來一往 |
| 閱讀 | 看懂表單、告示、價目表 |

「說」有兩種回饋：語音辨識逐字比對（機器聽不聽得懂，不是專業發音評分），以及錄音回放。

另外三個入口：

- **發音課**：12 課自然發音（看字母組合唸出聲音的規則），每課先看規則和例字，再做「聽聽看是哪一個字」和跟唸。
- **今日複習**：練過的單字、句型、聽力、回答會自動排進間隔複習。答對的隔 1、2、4、7、14 天再出現，答錯的當天就再考一次。
- **萬用句型表**：把所有單元用到的句型收在一頁，同一個句型的例句排在一起。

## AI 自由對話

每個單元最下面有「AI 自由對話」：沒有劇本，AI 扮演櫃檯、地勤、店員，跟你即時對話。每一回合它會回一句話（英文＋中文），把你剛才說的改成更自然的完整句，勾掉已經達成的任務目標，再給兩個可以接著說的句子。對話結束時，那些「更自然的說法」會排進今日複習。

這個功能要用你自己的 Anthropic API key，費用算在你的帳號上：

1. 到 Claude Console 建一把專用的 API key，並設定花費上限。
2. 打開「設定」→「AI 對話」，貼上 key 按儲存。
3. 需要省錢時在同一個地方把模型換成 Sonnet 或 Haiku。預設的 Opus 5.6 需要帳號保留 30 天資料才能用。

key 只存在這台裝置的瀏覽器裡（`localStorage` 的 `te.apiKey`），不會進這個 repo；你說的話由瀏覽器直接送到 Anthropic API。畫面會顯示每段對話用掉的 token 數，實際金額以 Console 帳單為準。

## 單元

| 場景 | 單元 |
|---|---|
| 先學這個 | 救命句（聽不懂的時候） |
| 機場 | 班機延誤、轉機到卡提克蘭、行李沒到 |
| 飯店 | 入住、押金與信用卡、點餐記房帳、送洗衣物、退房 |
| 紀念品店 | 問價格與殺價、刷卡與找回信用卡 |
| KKday 活動 | 機場接送（車＋船）、跳島與浮潛、拖曳傘與香蕉船、日落風帆船 |

## 裝置需求

- 語音朗讀、語音辨識、錄音都用瀏覽器內建功能，Android 請用 Chrome。
- 語音辨識需要網路；朗讀、錄音、閱讀可以離線使用。
- 學習紀錄只存在這台裝置的瀏覽器裡。

## 專案結構

```
index.html  styles.css  manifest.webmanifest  sw.js  icons/
js/app.js           路由
js/store.js         設定、進度、複習排程（localStorage，key 一律 te. 開頭）
js/speech.js        朗讀、語音辨識、錄音
js/match.js         句子正規化與逐字比對
js/ui.js            共用元件
js/ai.js            AI 對話：組請求、解析回覆、錯誤分類
js/exercises/       六關與複習卡
js/views/           首頁、單元頁、AI 對話、發音課、今日複習、句型表、設定頁
vendor/             打包好的官方 Anthropic SDK（產生物）
content/index.json  場景與單元清單
content/units/      每個單元一個 JSON
content/phonics.json 發音課
tools/              檢查與測試
```

網站本身沒有建置步驟，推上 `main` 後 GitHub Pages 直接發佈。

`vendor/anthropic-sdk.mjs` 是把鎖定版本的 `@anthropic-ai/sdk` 用 esbuild 打包成單一瀏覽器模組的產生物，只有升級 SDK 時才需要重做：

```sh
npm install
npm run vendor
```

## 改完之後要跑的指令

```sh
node tools/validate_content.mjs   # 內容欄位檢查
node tools/test_match.mjs         # 句子比對測試
node tools/gen_sw.mjs             # 重產 sw.js（資產清單與版本）
```

瀏覽器冒煙測試需要 `playwright-core` 與一個 Chromium 執行檔：

```sh
PLAYWRIGHT_CORE_DIR=<裝了 playwright-core 的資料夾> CHROMIUM_PATH=<Chromium 執行檔> node tools/smoke.mjs
PLAYWRIGHT_CORE_DIR=... CHROMIUM_PATH=... node tools/smoke.mjs --negative-control
PLAYWRIGHT_CORE_DIR=... CHROMIUM_PATH=... node tools/smoke.mjs --ai-only
```

AI 對話的測試把 `api.anthropic.com` 換成模擬回應，不會用到真的 key，也不會產生費用。

`sw.js` 是產生出來的，不要手改；改了任何會被快取的檔案都要重產，否則裝置上拿不到新版。

這個網站和同網域的其他 app 共用 Cache Storage 與 localStorage，所以快取名一律 `te-` 開頭、只清自己的舊快取，也不可以呼叫 `localStorage.clear()`。
