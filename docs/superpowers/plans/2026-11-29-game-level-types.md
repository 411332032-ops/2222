# 多種玩法關卡 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在現有的選項情境平台上，新增忙碌時段模擬、菜單記憶遊戲、話術語音關三種玩法，共用地圖、星級與結算。

**Architecture:** 關卡 JSON 加 `type` 欄位，`js/levels.js` 依類型分派驗證與網址。新玩法各有一個不碰 DOM 的 `<type>-core.js`（驗證、規則、計分，在 Node 測試）和一個 `<type>.js`（畫面，匯出 `mount(root, level, ctx): Promise<GameResult>`）。共用的 `game.html` 外殼載入玩法、用 `js/scoring.js` 算星級、用從 `ui-result.js` 抽出的 `js/result-view.js` 顯示結算。

**Tech Stack:** HTML、CSS、JavaScript（ES modules）、Node 24 內建 `node --test`、無頭 Edge 驗證畫面；零套件依賴。

**Spec:** `docs/superpowers/specs/2026-11-29-game-level-types-design.md`

## Global Constraints

- 純靜態、無框架、無第三方套件、無後端；Node 測試只用 `node:test` 與 `node:assert/strict`。
- 星級門檻：總分 ≥85 為 3、≥60 為 2、≥30 為 1，其餘 0；`maxStars`（預設 3）為上限。
- 關卡類型白名單：`script`（未填同義）、`ai-chat`、`rush`、`memory`、`speech`；`game.html` 只載入 `rush`、`memory`、`speech`。
- 來自 `content/` 或使用者的文字一律用 `textContent`，不當 HTML 解析。
- 語音辨識出的文字只存在記憶體，不寫入網址、`localStorage`、`sessionStorage`；同意記錄只用 `sessionStorage`，鍵名 `speech-consent`。
- `localStorage`／`sessionStorage` 讀寫全部包 `try/catch`，讀不到時照常運作。
- 新關卡檔 id：`i-rush-hour`、`j-menu-memory`、`k-speech-drill`；檔案放 `content/scenarios/`。
- 內容只使用菜單與 `content/sop/menu-faq.md` 上寫明的事實；不確定的一律走「向廚房或店長確認」，不編造店規。
- repo 可能是 CRLF（`core.autocrlf=true`）：用 Edit 工具做單行修改，或在腳本裡先正規化換行再寫回。
- 不 push、不合併進 `main`，除非使用者明確同意（repo 為公開）。
- commit 訊息結尾加：`Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`
- 驗證畫面的無頭 Edge 腳本與暫存檔放在 scratchpad 目錄，不進專案。

## Review Focus

1. 網址對不上類型：`game.html?id=` 缺少／不存在／是選項情境，以及 `play.html?id=` 指到新玩法，都要友善處理（訊息或轉址），不白屏、不噴錯。→ Task 4、6
2. `type` 拼錯或不支援（例如 `Rush`）：建置失敗並指出檔名，執行期只有該卡片顯示錯誤。→ Task 2
3. 計時不能依賴「tick 次數」：分頁在背景時 `setInterval` 會被節流，回來時狀態必須按真實經過的時間推進。→ Task 6、8
4. 連點與重複結束：忙碌中連點、計時到的同時點擊、`mount` 重複 resolve，結果只能算一次、星級只存一次。→ Task 6、8、10
5. 語音：同意後麥克風被拒、辨識途中離開頁面、`no-speech` 重試、辨識文字不得被持久化。→ Task 9、10

## File Structure

```
game.html  css/game.css  css/memory.css  css/rush.css  css/speech.css
js/scoring.js  js/levels.js  js/result-view.js  js/ui-game.js  js/speech.js
js/games/index.js                       # GAME_LOADERS：type → () => import(...)
js/games/memory-core.js  js/games/memory.js
js/games/rush-core.js    js/games/rush.js
js/games/speech-core.js  js/games/speech.js
content/scenarios/i-rush-hour.json  j-menu-memory.json  k-speech-drill.json
tests/scoring.test.js  levels.test.js  memory-core.test.js  rush-core.test.js
tests/speech-core.test.js  speech.test.js
修改：js/content.js  js/ui-map.js  js/ui-play.js  js/ui-result.js  scripts/build-manifest.mjs
      tests/content.test.js  tests/content-loader.test.js  tests/build-manifest.test.js  README.md
```

---

### Task 1: 共用計分 `js/scoring.js`

**Files:**
- Create: `js/scoring.js`
- Test: `tests/scoring.test.js`

**Interfaces:**
- Consumes: `verdict(scores)` from `js/engine.js`。
- Produces：
  - `starsFromScore(score: number, maxStars = 3): 0|1|2|3`
  - `verdictFromScore(score: number): string`（與 `engine.verdict` 同一組評語）
  - `experience(dimensions: {label: string, value: number}[]): number`（各 `value` 加總）

- [ ] **Step 1: 寫失敗測試** `tests/scoring.test.js`：

```js
for (const [s, e] of [[29,0],[30,1],[59,1],[60,2],[84,2],[85,3],[100,3],[0,0]]) assert.equal(starsFromScore(s), e)
assert.equal(starsFromScore(100, 2), 2); assert.equal(starsFromScore(70, 2), 2); assert.equal(starsFromScore(40, 2), 1)
assert.equal(verdictFromScore(80), verdict({satisfaction:80, professional:80, friendly:80}))
assert.notEqual(verdictFromScore(79), verdictFromScore(80))   // 三段：>=80、>=50、其餘
assert.equal(experience([{label:'a',value:50},{label:'b',value:25}]), 75); assert.equal(experience([]), 0)
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**（模組不存在）。
- [ ] **Step 3: 實作** `js/scoring.js`；`verdictFromScore` 直接呼叫 `verdict` 以共用評語。
- [ ] **Step 4: 執行 `npm test`，預期全部 PASS。**
- [ ] **Step 5: Commit** `feat: add shared scoring helpers`

### Task 2: 關卡類型分派 `js/levels.js` 並接上建置與載入

**Files:**
- Create: `js/levels.js`, `tests/levels.test.js`
- Modify: `scripts/build-manifest.mjs`, `js/content.js`, `tests/content.test.js`, `tests/build-manifest.test.js`, `tests/content-loader.test.js`

**Interfaces:**
- Consumes: `validateScenario` from `js/validate.js`。
- Produces（`js/levels.js`）：
  - `GAME_TYPES: string[]` = `['rush', 'memory', 'speech']`
  - `levelType(entry: {type?: string}): string`（未填回 `'script'`）
  - `validateLevel(level: unknown, sopIds: string[]): string[]`：非物件回報錯誤；`script`／`ai-chat` 交給 `validateScenario`；已註冊的玩法交給對應核心的 `validate`，並先檢查外層欄位 `id`、`title`、`icon`、`tag` 為非空字串；其餘回報「不支援的關卡類型「X」」。玩法驗證器放在模組內的 `VALIDATORS` 物件，**本任務為空**，後續任務各自註冊。
  - `levelUrl(meta: {id: string, type?: string}): string`：`script`／`ai-chat` → `play.html?id=<id>`，玩法類型 → `game.html?id=<id>`（id 以 `encodeURIComponent`）。
- 既有載入結果的欄位名 `scenario` 沿用，現在泛指「關卡物件」。

- [ ] **Step 1: 寫失敗測試** `tests/levels.test.js`：

```js
assert.deepEqual(validateLevel(validScript(), SOP), [])                         // 未填 type 視為 script
assert.deepEqual(validateLevel({id:'x',title:'t',icon:'i',tag:'g',type:'ai-chat'}, []), [])
assert.ok(validateLevel({...validScript(), type:'Rush'}, []).some(e => e.includes('Rush')))   // 拼錯
assert.ok(validateLevel({...validScript(), type:'rush'}, []).some(e => e.includes('不支援')))  // 尚未註冊
assert.ok(validateLevel(null, []).length)
assert.equal(levelType({}), 'script'); assert.equal(levelType({type:'memory'}), 'memory')
assert.equal(levelUrl({id:'a-serving'}), 'play.html?id=a-serving')
assert.equal(levelUrl({id:'j-menu-memory', type:'memory'}), 'game.html?id=j-menu-memory')
```

另在 `build-manifest.test.js` 加：type 為 `bogus` 的檔案回報錯誤且訊息含檔名與 `bogus`；在 `content-loader.test.js` 加：關卡檔內容的 `type` 為 `bogus` 時，該項 `error` 含「不支援」，其他項正常。

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 實作** `js/levels.js`；`build-manifest.mjs` 與 `content.js` 改呼叫 `validateLevel`，manifest 的 `type` 寫成 `data.type ?? 'script'`（`ai-chat` 保留）；`content.js` 的 `loadItem` 維持「`ai-chat` 不抓檔、無錯誤」。
- [ ] **Step 4: 讓內容測試只套用在選項情境：**`tests/content.test.js` 裡「對話樹結構」「最佳／最差路線」「`speak` 規則」「更有挑戰性」各迴圈，改成只處理 `type` 為 `script` 的條目（`manifest.scenarios.filter(s => s.type === 'script')`）。
- [ ] **Step 5: 執行 `npm test`，預期全部 PASS**（既有 89 項加上新增的）。
- [ ] **Step 6: Commit** `feat: dispatch level validation by type`

### Task 3: 抽出共用結算元件 `js/result-view.js`

**Files:**
- Create: `js/result-view.js`
- Modify: `js/ui-result.js`

**Interfaces:**
- Consumes: `levelUrl`（Task 2）、`loadSop`、`getBestStars`/`saveBestStars`。
- Produces：`renderResult(root: HTMLElement, data: ResultData): void`
  ```
  ResultData = {
    title: string, icon: string, stars: 0|1|2|3, previousBest: number,
    dimensions: {label: string, value: number}[], verdictText: string,
    review: {text: string, sop?: string}[],            // sop 為 SOP id
    sopList: {id,file,title,draft?}[], loadSop: (entry) => Promise<string>,
    actions: {href: string, label: string, primary?: boolean}[],
    note?: string                                       // 例如「自評」，顯示在副標
  }
  ```
  畫面與現有結算頁一致：副標（新紀錄／演練完成）、星星、經驗值（`experience(dimensions)` 的跳動數字，保底計時器保留）、分項長條、評語、建議複習（無項目時顯示「沒有需要特別複習的地方，做得很好！🎉」；SOP 展開與「待確認」標籤沿用）、按鈕列。

- [ ] **Step 1: 擷取基準（行為不變的證據）：**用無頭 Edge 對 `npm run serve` 的下列網址各存一份 `<main>` 純文字到 scratchpad：`result.html?id=b-allergen&path=2,0,0`、`…path=1,1,2`（三項建議複習）、`result.html?id=d-complaint&path=2,0,0`、`result.html?id=b-allergen&path=a,b`（錯誤訊息）。預期：四份檔案存在且內容非空。
- [ ] **Step 2: 實作** `renderResult`，並把 `ui-result.js` 改成：載入關卡、`replay`、組出 `ResultData`（分項用 `satisfaction`/`professional`/`friendly` 的中文標籤；`review` 為「你選了：…」加上該選項的 `sop`，篩選條件不變），其餘錯誤訊息邏輯不動。「下一關」連結改用 `levelUrl(next.meta)`。
- [ ] **Step 3: 重新擷取同樣四個網址並與基準逐字比對**，預期完全相同；再執行 `npm test` 預期 PASS。
- [ ] **Step 4: Commit** `refactor: extract shared result view`

### Task 4: `game.html` 外殼、地圖類型標籤、`play.html` 轉址

**Files:**
- Create: `game.html`, `css/game.css`, `js/ui-game.js`, `js/games/index.js`
- Modify: `js/ui-map.js`, `css/map.css`, `js/ui-play.js`

**Interfaces:**
- Consumes: `loadCatalog`（`items[i] = {meta, scenario, error}`）、`levelType`、`levelUrl`、`GAME_TYPES`（Task 2）、`starsFromScore`、`verdictFromScore`、`experience`（Task 1）、`renderResult`（Task 3）、`getBestStars`/`saveBestStars`。
- Produces：
  - `js/games/index.js` 匯出 `GAME_LOADERS: Record<string, () => Promise<{mount: Function}>>`，**本任務為空物件**，各玩法任務各加一筆。
  - `GameResult = { score: number, dimensions: {label,value}[], review: {text, sop?}[], maxStars?: number }`；`mount(root, level, ctx: {loadSop, sopList, reducedMotion}): Promise<GameResult>`。`maxStars` 小於 3 代表自評：外殼把 `note` 設為「自評（最高兩星）」傳給 `renderResult`。
  - `ui-game.js` 流程：讀 `?id=`；找不到、缺少、`error`、類型不在 `GAME_TYPES` 或沒有對應 loader 時，顯示訊息與「回關卡地圖」；選項情境的 id 則 `location.replace(levelUrl(meta))`。載入後呼叫 `mount`，**只處理一次**結果：存最佳星級、顯示 `renderResult`（`stars = starsFromScore(score, maxStars)`、`verdictText = verdictFromScore(score)`、`actions` 含「重玩這關」＝重新整理本頁、「下一關 →」（下一個可玩關卡，用 `levelUrl`）、「回關卡地圖」）。
  - 地圖卡片：連結用 `levelUrl(meta)`；非選項情境顯示類型標籤（`rush` ⏱ 限時、`memory` 🧠 記憶、`speech` 🎤 語音）並以類型圖示取代顧客表情；選項情境卡片外觀不變。**修正**：`scenario?.customer.mood` 對玩法關卡會是 `undefined.mood`，改成只在選項情境讀取。
  - `ui-play.js`：載入後若 `levelType(item.meta)` 在 `GAME_TYPES`，`location.replace(levelUrl(item.meta))`。

- [ ] **Step 1: 實作** 上述檔案（`game.html` 引入 `css/base.css`、`animations.css`、`game.css`，以及之後各玩法的 CSS）。
- [ ] **Step 2: 驗證（`npm run serve`＋無頭 Edge）：**
  - `game.html`（無 id）、`?id=zzz`、`?id=a-serving`（選項情境）：各顯示訊息或轉到 `play.html?id=a-serving`，不白屏。
  - 地圖仍是八張卡片，卡片連結與外觀和改動前相同；375px 無橫向溢位。
  - 執行 `npm test`，預期 PASS。
- [ ] **Step 3: Commit** `feat: add game shell and typed map cards`

### Task 5: 菜單記憶核心 `js/games/memory-core.js`

**Files:**
- Create: `js/games/memory-core.js`
- Test: `tests/memory-core.test.js`
- Modify: `js/levels.js`（註冊 `memory` 驗證器）

**Interfaces:**
- Produces：
  - `validate(level, sopIds): string[]`，規則照 spec 3.2：`rounds` 非空；`match` 4 到 8 組且左右文字各自不重複；`sort` 2 到 4 個格子、4 到 10 個項目、每個 `bucket` 存在；`quiz` 5 到 15 句、`answer` 為布林；`timeLimitSec` 20 到 180、`secPerItem` 3 到 15；`sop` 存在；未知的 `kind` 回報錯誤；任何輸入都不丟例外。
  - `matchAttempt(state, leftIndex, rightIndex): {state, correct: boolean}`，`state = {matched: boolean[], firstTry: (boolean|null)[]}`（初始以 `createMatchState(pairCount)` 建立，每個 `firstTry` 為 `null`）；每個左項第一次被嘗試時記錄對錯。
  - `scoreMemory(level, results: boolean[][]): {score: number, dimensions: {label,value}[], review: {text, sop?}[]}`：`results[r][i]` 為該輪第 i 項是否答對；分項標籤配對／分類／速答（同種類型合併；沒出現的類型不列）；總分 = 總答對 ÷ 總項目 × 100，皆取整數；`review` 為答錯項目（配對：「菜名 ↔ 說明」；分類：「品項（應為：格子名稱）」；速答：「敘述（正確答案：對／錯）」），帶該輪的 `sop`。`results` 長度與項目數不符時，缺少的視為答錯。

- [ ] **Step 1: 寫失敗測試**（以包含 `match`、`sort`、`quiz` 各一輪的小關卡為基準，逐項改壞）：

```js
assert.deepEqual(validate(valid(), SOP), [])
// 配對少於 4 組、多於 8 組、左項或右項文字重複，各回報錯誤；分類少於 2 個格子或項目數超範圍也各回報錯誤
assert.ok(errs(l => l.rounds[1].items[0].bucket = 'zzz').some(e => e.includes('zzz')))
assert.ok(errs(l => l.rounds[2].secPerItem = 1).length); assert.ok(errs(l => l.rounds[0].sop = 'nope').length)
assert.ok(errs(l => l.rounds[0].kind = 'foo').length); assert.ok(validate(null, []).length)
let m = createMatchState(2); ({state: m} = matchAttempt(m, 0, 1)); assert.equal(m.firstTry[0], false)
({state: m} = matchAttempt(m, 0, 0)); assert.equal(m.firstTry[0], false); assert.equal(m.matched[0], true)  // 第一次錯就一直記為錯
({state: m} = matchAttempt(m, 1, 1)); assert.equal(m.firstTry[1], true)
const all = scoreMemory(level, level.rounds.map(r => itemsOf(r).map(() => true)))   // 全對
assert.equal(all.score, 100); assert.deepEqual(all.review, [])
assert.equal(scoreMemory(level, level.rounds.map(r => itemsOf(r).map(() => false))).score, 0)
// 一輪全對、兩輪全錯：分項只在對應類型出現；缺少的 results 視為答錯
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 實作** `memory-core.js`，並在 `js/levels.js` 的 `VALIDATORS` 註冊 `memory`。補測試：註冊後 `validateLevel({...validMemory, type:'memory'}, SOP)` 為空陣列，且 `build-manifest` 的 manifest 條目 `type` 為 `'memory'`。
- [ ] **Step 4: 執行 `npm test`，預期全部 PASS。**
- [ ] **Step 5: Commit** `feat: add menu memory core`

### Task 6: 菜單記憶畫面與第 10 關內容

**Files:**
- Create: `js/games/memory.js`, `css/memory.css`, `content/scenarios/j-menu-memory.json`
- Modify: `js/games/index.js`（加 `memory` loader）, `game.html`（引入 `css/memory.css`）, `tests/content.test.js`

**Interfaces:**
- Consumes: `matchAttempt`、`createMatchState`、`scoreMemory`（Task 5）。
- Produces：`mount(root, level, ctx): Promise<GameResult>`（依序玩完所有 `rounds`，結束時 resolve 一次）。計時用 `performance.now()` 的真實經過時間，每輪時間到會結束該輪（即使分頁曾在背景）；畫面互動元素帶 `data-role`：`match-left`、`match-right`、`sort-item`、`sort-bucket`、`quiz-true`、`quiz-false`、`round-done`，供畫面驗證使用。配對右欄順序以洗牌呈現（洗牌函式可注入，預設用 `Math.random`）。
- 內容 `j-menu-memory.json`：配對 6 組（葡萄牙炸蝦肉丸蕃茄燉菜、京都風燒牛五花、川味乾鍋炙燒豬五花、孩子的蝦蝦球、英式炸魚薯條、沙丘咖哩唐揚雞，說明取自菜單原文）；分類兩輪（辣味標示：標示辣／標示不辣／沒寫要確認；飲品標示：標示無咖啡因／含酒精／沒寫要確認）；速答約 10 句。**每個答案都必須能在 `menu-faq.md` 或菜單原文找到依據。**所有 `sop` 指向 `menu-faq`。

- [ ] **Step 1: 寫失敗的內容測試：**在 `tests/content.test.js` 把預期關卡清單加上 `j-menu-memory`（共 9 個）；新增：`j-menu-memory` 的 manifest 條目 `type === 'memory'`；用核心算「全對」得 100 分（三星）、「全錯」得 0 分。預期 FAIL（檔案不存在）。
- [ ] **Step 2: 撰寫** `j-menu-memory.json` 與 `memory.js`、`memory.css`，加入 loader。執行 `npm test`，預期 PASS。
- [ ] **Step 3: 畫面驗證（無頭 Edge＋DevTools 協定，`npm run serve`）：**一個腳本讀取關卡 JSON，依 `data-role` 真實點擊：
  - 全對路線：玩完全部輪次後出現結算，三星、分項三項、建議複習為「沒有需要特別複習」。
  - 全錯＋故意逾時：零星，建議複習列出答錯項目且 SOP 標題旁有「待確認」。
  - 配對第一次點錯再點對：該項仍算首次答錯。
  - 同一輪時間到的同時連點：結算只出現一次、`localStorage` 星級只寫一次。
  - 地圖有 9 張卡片，第 10 關顯示 🧠 標籤，點擊進入 `game.html?id=j-menu-memory`；`play.html?id=j-menu-memory` 轉到 `game.html`。
- [ ] **Step 4: Commit** `feat: add menu memory game and level`

### Task 7: 忙碌時段核心 `js/games/rush-core.js`

**Files:**
- Create: `js/games/rush-core.js`
- Test: `tests/rush-core.test.js`
- Modify: `js/levels.js`（註冊 `rush`）

**Interfaces:**
- Produces（狀態可就地修改並回傳）：
  - `validate(level, sopIds): string[]`：規則照 spec 3.1（`tables` 1–6、`durationSec` 30–300、事件動作 2–4 個且至少一個 `correct`、`patienceSec` 5–60、`busySec` 0.5–5、`table` 在範圍內、`at` < `durationSec`、`mood` 屬於 `MOODS`、同桌下一事件 `at` ≥ 前一事件 `at + patienceSec`、`sop` 存在；`scoring` 若有，各值為數字）；不丟例外。
  - `createRush(level): RushState`，欄位 `score`（起始 `scoring.start`，預設 50）、`busyUntil`、`tables: (OpenEvent|null)[]`、`finished: boolean`、`now`，以及統計。`OpenEvent` 含 `eventIndex`、`deadline`（初始 `at + patienceSec`）、`firstTry: boolean`。
  - `advance(state, nowSec): RushState`：依時間順序處理事件出現（`at`）、離開（到 `deadline`，口碑 `+left`，預設 -15）、結束（`durationSec` 時仍開著的視同離開；全部事件都已解決或離開則提早結束）。結果**不依賴呼叫的步長**（一次跳到 `nowSec` 與分很多次推進相同）。口碑每次變動後限制在 0 到 100。
  - `act(state, nowSec, table, actionIndex): {ok: boolean, reason?: 'busy'|'empty'|'invalid'|'finished', correct?: boolean}`：先 `advance` 到 `nowSec`；忙碌中回 `busy`；該桌沒有開著的事件回 `empty`；正確動作：解決事件、口碑 `+correct`（預設 10）、記錄剩餘耐心；錯誤動作：口碑 `+wrong`（預設 -8）、`deadline` 提前 `0.25 × patienceSec`、`firstTry` 變 `false`、事件仍開著；兩者都讓 `busyUntil = nowSec + busySec`。
  - `summarize(state, level): {score, dimensions, review}`：分項口碑、專業度（一次做對的事件 ÷ 事件總數 × 100）、反應速度（解決時剩餘耐心平均 × 100，離開／未解決算 0），取整數；`review` 含選過的錯誤動作（帶其 `sop`）與氣走客人的事件。

- [ ] **Step 1: 寫失敗測試**（以 2 桌、3 個事件的小關卡為基準）：

```js
assert.deepEqual(validate(valid(), SOP), [])   // 逐項改壞：缺欄位、數值超範圍、同桌事件重疊、sop 不存在、沒有正確動作、mood 不合法
// 時間：advance(s, 5) 與分 50 次推進到 5 的結果完全相同
// act：忙碌中回 busy 且口碑不變；空桌回 empty；正確動作 +10、錯誤動作 -8 且 deadline 提前 0.25*patienceSec 並可再選；
// 錯誤後再選對：firstTry 為 false，專業度不計入
// 離開：advance 過 deadline，口碑 -15、事件關閉；時間到仍開著的事件視同離開；全部處理完提早 finished
// 口碑上下限：連續大扣不低於 0，連續大加不超過 100
// summarize：專業度、速度（立刻解決接近 100、離開為 0）、review 內容
// 機器人（測試檔內自行撰寫）：perfect = 依 at 排序，等到 max(at, busyUntil) 後用第一個 correct 動作處理 → score >= 85
//                          idle = 什麼都不做，advance 到 durationSec → starsFromScore(score) === 0
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 實作** `rush-core.js` 並註冊驗證器；補測試：註冊後 `validateLevel` 接受合法的 `rush` 關卡。
- [ ] **Step 4: 執行 `npm test`，預期全部 PASS。**
- [ ] **Step 5: Commit** `feat: add rush-hour simulation core`

### Task 8: 忙碌時段畫面與第 9 關內容

**Files:**
- Create: `js/games/rush.js`, `css/rush.css`, `content/scenarios/i-rush-hour.json`
- Modify: `js/games/index.js`（加 `rush` loader）, `game.html`（引入 `css/rush.css`）, `tests/content.test.js`

**Interfaces:**
- Consumes: `createRush`、`advance`、`act`、`summarize`（Task 7）、`MOOD_EMOJI`。
- Produces：`mount(root, level, ctx): Promise<GameResult>`。畫面：上方倒數與口碑；N 張桌子（表情、需求氣泡、耐心條、`mood-*` 動畫）；點桌子顯示狀況與動作按鈕；玩家忙碌時顯示進度條並讓按鈕失效，點擊時提示「你正在忙」。時間用 `performance.now()` 相對起點的真實秒數餵給 `advance`／`act`（畫面用 `requestAnimationFrame` 或定時器重繪，狀態不依賴重繪次數）。結束（`state.finished`）後只 resolve 一次。互動元素 `data-role`：`table`（帶 `data-table`）、`action`（帶 `data-index`）、`busy`。手機寬度下桌子改為兩欄。
- 內容 `i-rush-hour.json`：`durationSec` 90、`tables` 4、約 8 個事件（送錯餐、問過敏原［正確動作是向廚房確認］、要結帳、孩子的餐點還沒來、等位、含酒精汽泡點給孩子等），對錯依 SOP；每個事件 2 到 4 個動作，錯誤動作帶 `sop`。

- [ ] **Step 1: 寫失敗的內容測試：**預期清單加上 `i-rush-hour`（共 10 個）；`i-rush-hour` 通過驗證；用 Task 7 的 perfect／idle 機器人對真實關卡：perfect 得三星、idle 得零星（同時證明所有事件在忙碌鎖下仍來得及處理）。預期 FAIL。
- [ ] **Step 2: 撰寫內容與畫面，加入 loader**，執行 `npm test`，預期 PASS。若 perfect 機器人拿不到三星，調整事件間隔、`busySec` 或 `patienceSec` 直到通過。
- [ ] **Step 3: 畫面驗證（無頭 Edge＋DevTools 協定）：**
  - 腳本讀取關卡，依事件時間點擊桌子與正確動作，玩完得到三星結算。
  - 忙碌中再點另一個動作：口碑不變、出現「你正在忙」。
  - 什麼都不做：客人陸續氣走，結算零星，建議複習列出氣走的事件。
  - 暫停輪詢數秒後再恢復（模擬背景分頁）：狀態仍依真實時間推進，不會「補回」多餘時間。
  - 結算只出現一次、星級只寫一次；地圖 10 張卡片、第 9 關 ⏱ 標籤；375px 版面可用。
- [ ] **Step 4: Commit** `feat: add rush-hour game and level`

### Task 9: 話術語音核心與辨識包裝

**Files:**
- Create: `js/games/speech-core.js`, `js/speech.js`
- Test: `tests/speech-core.test.js`, `tests/speech.test.js`
- Modify: `js/levels.js`（註冊 `speech`）

**Interfaces:**
- Produces（`speech-core.js`）：
  - `validate(level, sopIds): string[]`：規則照 spec 3.3；`sample` 必須命中所有要點且不命中任何禁語（用下面的 `judgeAnswer` 檢查）；不丟例外。
  - `normalizeSpeech(text: string): string`：去除標點與空白、轉小寫。
  - `judgeAnswer(question, candidates: string[]): {pointsHit: boolean[], forbiddenHit: boolean[]}`：任一候選（先正規化）含任一同義說法（也先正規化）即命中。
  - `scoreQuestion(a: {pointsHit: boolean[], forbiddenHit: boolean[], volumeOk: boolean|null}): number`：要點命中比例 × 60 + 沒說禁語 20 + 音量達標 20，取整數；`volumeOk` 為 `null` 時拿掉音量那 20 並把其餘按 100/80 放大。
  - `scoreSpeech(level, answers: {pointsHit, forbiddenHit, volumeOk}[]): {score, dimensions, review}`：總分為各題平均；分項「說到要點」「沒說禁語」「音量」（所有題目的 `volumeOk` 皆為 `null` 時不列音量）；`review` 為漏掉要點或說了禁語的題目（帶該題 `sop`）。
- Produces（`js/speech.js`）：
  - `isSpeechSupported(win = window): boolean`
  - `listenOnce(opts: {win?, lang?: string, maxSec: number, onInterim?: (text: string) => void}): {promise: Promise<{candidates: string[]}>, stop(): void}`：用 `SpeechRecognition`／`webkitSpeechRecognition`，`lang` 預設 `zh-TW`、開啟即時結果、`maxAlternatives` 3；到 `maxSec` 自動停止。`promise` 失敗時丟 `SpeechError`，其 `code` 為 `'unsupported'|'denied'|'network'|'audio'|'no-speech'|'aborted'`（對應 `not-allowed`／`service-not-allowed`→`denied`、`network`→`network`、`audio-capture`→`audio`、`no-speech`→`no-speech`、`aborted`→`aborted`）。`win` 可注入假物件，方便測試。

- [ ] **Step 1: 寫失敗測試：**

```js
// speech-core
assert.deepEqual(validate(valid(), SOP), [])   // 逐項改壞：題數、要點／禁語數量、anyOf 含空字串、maxSec 超範圍、sample 沒命中要點、sample 說了禁語、sop 不存在
assert.equal(normalizeSpeech('向，廚房 確認！'), '向廚房確認')
// judgeAnswer：同義說法任一命中；第二、三個候選命中也算；禁語命中；空候選全未命中
assert.equal(scoreQuestion({pointsHit:[true,true], forbiddenHit:[false], volumeOk:true}), 100)
assert.equal(scoreQuestion({pointsHit:[true,false], forbiddenHit:[false], volumeOk:false}), 50)   // 30+20+0
assert.equal(scoreQuestion({pointsHit:[true,true], forbiddenHit:[false], volumeOk:null}), 100)    // 放大
assert.equal(scoreQuestion({pointsHit:[false], forbiddenHit:[false], volumeOk:null}), 25)         // 沉默：20 放大為 25，低於一星門檻
// scoreSpeech：sample 逐題全命中且音量達標 → 100；全沉默 → starsFromScore === 0；review 內容；全 null 音量時不列「音量」分項
// speech.js（以注入的假辨識類別測）：結果事件 → candidates 依序為各候選；interim 回呼；error 事件對應錯誤碼；maxSec 到自動停止；
// isSpeechSupported 在沒有任何建構式時為 false
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 實作兩個模組並註冊驗證器**；補測試：註冊後 `validateLevel` 接受合法的 `speech` 關卡。
- [ ] **Step 4: 執行 `npm test`，預期全部 PASS。**
- [ ] **Step 5: Commit** `feat: add speech drill core and recognizer wrapper`

### Task 10: 話術語音畫面、第 11 關內容、同意與退回

**Files:**
- Create: `js/games/speech.js`, `css/speech.css`, `content/scenarios/k-speech-drill.json`
- Modify: `js/games/index.js`（加 `speech` loader）, `game.html`（引入 `css/speech.css`）, `tests/content.test.js`

**Interfaces:**
- Consumes: `scoreSpeech`、`judgeAnswer`（Task 9）、`isSpeechSupported`、`listenOnce`、`SpeechError`（Task 9）、`startMic`（`js/mic.js`）、`createDetector`、`dbToFraction`（`js/volume.js`）。
- Produces：`mount(root, level, ctx): Promise<GameResult>`：
  - **同意畫面**（支援辨識時才顯示，除非 `sessionStorage['speech-consent']` 已是 `yes`／`no`）：白話說明聲音會由瀏覽器送給辨識服務（Chrome 是 Google、Edge 是 Microsoft）、本網站不錄音也不儲存；按鈕「同意並開始」（記 `yes`）與「不用語音辨識，改自評」（記 `no`）。不支援辨識時不顯示，直接說明並進入自評。
  - **語音模式**每題：顯示客人的話，「開始說話」啟動 `listenOnce` 與音量偵測（`volumeOk` = 偵測器在說話期間曾達 `loud`；`startMic` 失敗則 `null`），即時顯示辨識文字與音量條；結束後用 `judgeAnswer` 判定並亮起要點、標示禁語。`no-speech` 讓該題重試；`denied`／`network`／`audio` 自動切到自評並顯示原因；`aborted`（離開頁面）不計分。離開頁面時（`pagehide`）停止辨識與麥克風。
  - **自評模式**：每題顯示要點與禁語的勾選框，玩家勾選後送出；音量照樣偵測。**只要有任何一題是自評（包含中途因錯誤退回），`GameResult.maxStars` 就是 2**；`dimensions`、`review` 的算法不變。
  - 辨識文字只存在記憶體，不寫入任何儲存。互動元素 `data-role`：`consent-yes`、`consent-no`、`start-speaking`、`transcript`、`point`（帶 `data-hit`）、`forbidden`、`self-check`、`next-question`。
- 內容 `k-speech-drill.json`：3 題。（1）客人問青醬有沒有堅果：要點「向廚房確認」、「請稍等」，禁語「應該沒有」「不會有」，`sop: allergen-check`；（2）客人要無咖啡因飲品：要點說出白桃精靈烏龍茶或蘋果樂園博士茶、說明標示無咖啡因，禁語「沒什麼咖啡因」，`sop: menu-faq`；（3）客人抱怨等太久：要點道歉、去出餐口確認進度，禁語「客人比較多」「廚房太慢」，`sop: complaint-response`。每題 `sample` 為完整標準答案。

- [ ] **Step 1: 寫失敗的內容測試：**預期清單加上 `k-speech-drill`（共 11 個）；通過驗證（含每題 `sample` 命中全部要點、不含禁語）；對核心：`sample` 逐題答案得三星、沉默得零星。預期 FAIL。
- [ ] **Step 2: 撰寫內容與畫面，加入 loader**，執行 `npm test`，預期 PASS。
- [ ] **Step 3: 畫面驗證（無頭 Edge＋DevTools 協定；用 `Page.addScriptToEvaluateOnNewDocument` 注入「假的辨識建構式」，依事先指定的句子觸發結果／錯誤事件；音量用假麥克風音檔）：**
  - 同意畫面出現；按「同意並開始」後說出 `sample`：要點全部亮起、無禁語，加上大聲音檔得三星，且 `sessionStorage` 有 `speech-consent=yes`、**沒有任何辨識文字被存入 `localStorage` 或 `sessionStorage`**。
  - 說出含禁語的句子：禁語被標示、該題扣分；建議複習出現該題與 `allergen-check`。
  - 注入 `no-speech`：同一題可重試，不切換模式。注入 `not-allowed`／`network`：自動切到自評並顯示原因。
  - 不注入任何建構式（模擬 Firefox）：不顯示同意畫面，直接自評；自評全勾得到最高兩星，標示「自評」。
  - 按「不用語音辨識」後重新整理再進入：不再詢問（記為 `no`）；開新分頁會再問。
  - 辨識途中離開頁面：麥克風停止；重複點「下一題」不會使結算出現兩次、星級只寫一次。
  - 地圖 11 張卡片，第 11 關 🎤 標籤；375px 版面可用。
- [ ] **Step 4: Commit** `feat: add speech drill game and level`

### Task 11: 文件與整體驗證

**Files:**
- Modify: `README.md`

- [ ] **Step 1: 更新 `README.md`：**關卡類型說明（三種新玩法、`type` 欄位、資料格式連到 spec 第 3 節）、語音辨識的隱私與瀏覽器支援、如何在本機試玩、驗證器與機器人測試的用意。
- [ ] **Step 2: 執行 `npm test`**，預期全部 PASS；執行 `npm run build:manifest`，預期 `11 scenarios`。
- [ ] **Step 3: 整體走查（無頭 Edge）：**地圖 11 關；八個選項情境各用一條路線打到結算，行為與外觀與改動前相同（含 Task 3 的基準網址）；三種新玩法各玩一遍；手機寬度。
- [ ] **Step 4: Commit** `docs: document the new level types`
- [ ] **Step 5: 向使用者確認後才發佈：**說明 push 會讓內容公開，詢問是否合併進 `main` 並推送；同意後再執行，等部署成功（失敗時只重跑失敗的工作）並確認線上網站。另提醒：真實語音辨識的準確度與音量門檻需用 Chrome 加真麥克風試用。
