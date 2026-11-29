# 外場新人 RPG 情境演練平台 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立可部署在 GitHub Pages 的靜態網站，讓餐廳外場新人在四個腳本式情境中演練、獲得評分與 SOP 複習建議。

**Architecture:** 純靜態 ES modules。核心邏輯（`validate.js`、`engine.js`）不碰 DOM，Node 與瀏覽器共用，用 Node 內建測試器驗證。三個頁面各有一個 `ui-*.js` 只負責畫面與動畫。`scripts/build-manifest.mjs` 掃描 `content/` 產生 `manifest.json`，由 GitHub Actions 在部署時執行。結算頁不靠儲存空間傳遞結果：play 頁把選項索引放進網址（`result.html?id=…&path=0,1,0`），result 頁用 `replay` 重算。

**Tech Stack:** HTML、CSS、JavaScript（ES modules）、Node 24 內建 `node --test`、GitHub Actions（Pages）。零執行期與測試依賴，不用 `npm install`。

**Spec:** `docs/superpowers/specs/2026-11-29-restaurant-rpg-training-design.md`

## Global Constraints

- 不使用前端框架、不需編譯、沒有第三方套件。
- 情境檔欄位與 spec 第 4 節一致；`mood` 只能是 `happy`、`worried`、`angry`、`confused`、`neutral`。
- 三個分數維度：`satisfaction`、`professional`、`friendly`；起始值皆 50，範圍 0 到 100，`effect` 為整數可為負、缺省為 0。
- 星級只看最終 `satisfaction`：≥85 為 3，≥60 為 2，≥30 為 1，其餘 0。
- 滿意度低於 30 時，滿意度條變紅並震動。
- 四個情境 id：`a-serving`、`b-allergen`、`c-spice`、`d-complaint`；每個約 3 到 4 輪、每個節點 3 到 4 個選項。
- `type: "ai-chat"` 的情境第一階段只顯示「未開放」，不可進入。
- 所有來自 `content/` 的文字一律用 `textContent` 顯示，不當 HTML 解析；SOP 以純文字（`white-space: pre-wrap`）顯示，不引入 Markdown 函式庫。
- 進度只存 `localStorage`，所有讀寫包 `try/catch`，讀不到時網站照常運作。
- 不 push 到 GitHub、不啟用 Pages，除非使用者明確同意（repo 為公開）。
- commit 訊息結尾加：`Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`

## Review Focus

1. 對話樹含迴圈（A→B→A）：建置驗證須擋下，否則玩家可能無限循環。→ Task 1
2. 選項 `next` 或 `sop` 指到不存在的目標：建置失敗並指出檔名，執行期只讓該卡片顯示錯誤。→ Task 1、3、5
3. `play.html` 的 `?id=` 缺少或不存在、`result.html` 的 `path` 亂填或尚未打完：顯示友善訊息與返回連結，不白屏。→ Task 7、8
4. `localStorage` 被禁用（無痕或封鎖）：地圖與結算照常運作，只是沒有星級紀錄。→ Task 5
5. 顧客台詞或 SOP 含 `<script>`、`<img onerror>` 之類字串：只能當文字顯示。→ Task 7、8
6. `manifest.json` 抓取失敗（404 或離線）：地圖頁顯示錯誤訊息與重試，不是空白。→ Task 6

## File Structure

```
package.json  .gitignore  README.md
index.html  play.html  result.html
css/base.css  css/animations.css  css/map.css  css/play.css  css/result.css
js/moods.js        # MOODS 與 mood→emoji
js/validate.js     # validateScenario（Node 與瀏覽器共用）
js/engine.js       # 純邏輯：session、計分、星級、replay
js/content.js      # 瀏覽器端載入 manifest、情境、SOP
js/storage.js      # localStorage 最佳星級
js/ui-map.js  js/ui-play.js  js/ui-result.js
scripts/build-manifest.mjs  scripts/serve.mjs
content/scenarios/*.json  content/sop/*.md   # manifest.json 為產物，已 gitignore
tests/*.test.js
.github/workflows/pages.yml
```

---

### Task 1: 專案骨架與情境驗證器

**Files:**
- Create: `package.json`, `.gitignore`, `js/moods.js`, `js/validate.js`
- Test: `tests/validate.test.js`

**Interfaces:**
- Produces: `js/moods.js` 匯出 `MOOD_EMOJI`（`happy 😊`、`worried 😟`、`angry 😠`、`confused 😕`、`neutral 🙂`）與 `MOODS = Object.keys(MOOD_EMOJI)`。
- Produces: `js/validate.js` 匯出 `validateScenario(scenario: unknown, sopIds: string[]): string[]`，回傳錯誤訊息陣列，空陣列代表合法。

- [ ] **Step 1: 建立 `package.json`**：`"type": "module"`，scripts：`test` = `node --test "tests/**/*.test.js"`、`build:manifest` = `node scripts/build-manifest.mjs`、`serve` = `node scripts/serve.mjs`。`.gitignore` 含 `content/manifest.json`、`node_modules/`。
- [ ] **Step 2: 寫失敗測試** `tests/validate.test.js`，以一個合法的小情境（兩節點、各兩個選項）為基準，逐項改壞：

```js
assert.deepEqual(validateScenario(valid(), ['allergen-check']), [])
assert.ok(errs(m => delete m.title).some(e => e.includes('title')))          // 必填欄位
assert.ok(errs(m => m.customer.mood = 'sleepy').length)                      // mood 不在 MOODS
assert.ok(errs(m => m.nodes.n1.choices[0].next = 'zzz').some(e => e.includes('zzz')))   // next 不存在
assert.ok(errs(m => m.nodes.n1.choices[0].sop = 'nope').some(e => e.includes('nope')))  // sop 不存在
assert.ok(errs(m => m.nodes.n1.choices[0].effect.satisfaction = 1.5).length) // 非整數
assert.ok(errs(m => m.nodes.n1.choices = []).length)                          // 沒有選項
assert.ok(errs(m => { m.nodes.n2.choices[0].next = 'n1' }).some(e => e.includes('迴圈'))) // 迴圈
assert.ok(errs(m => m.start = 'zzz').length)                                  // start 不存在
assert.deepEqual(validateScenario({ id:'x', title:'t', icon:'🤖', tag:'g', type:'ai-chat' }, []), []) // ai-chat 只驗外層欄位
assert.ok(validateScenario(null, []).length)                                  // 非物件不丟例外
```

- [ ] **Step 3: 執行 `npm test`，預期 FAIL**（模組不存在）。
- [ ] **Step 4: 實作** `moods.js` 與 `validate.js`。迴圈偵測：從 `start` 做深度優先，遇到仍在遞迴堆疊上的節點即報「迴圈」。任何輸入都只回傳錯誤，不丟例外。
- [ ] **Step 5: 執行 `npm test`，預期全部 PASS。**
- [ ] **Step 6: Commit** `feat: add scenario validator and project scaffold`

### Task 2: 對話引擎

**Files:**
- Create: `js/engine.js`
- Test: `tests/engine.test.js`

**Interfaces:**
- Consumes: 合法情境物件（Task 1 的格式）。
- Produces（皆為純函式，不修改傳入的 session）：
  - `createSession(scenario): Session`，`Session = { nodeId: string|null, mood: string, scores: {satisfaction, professional, friendly}, history: {nodeId: string, choiceIndex: number}[], finished: boolean }`
  - `getNode(session, scenario): Node|null`（已結束回傳 `null`）
  - `choose(session, scenario, choiceIndex): Session`
  - `replay(scenario, choiceIndexes: number[]): Session`
  - `starRating(session): 0|1|2|3`
  - `verdict(scores): string`：三項平均 ≥80、≥50、其餘三段中文評語。

- [ ] **Step 1: 寫失敗測試** `tests/engine.test.js`：

```js
const s0 = createSession(sc)
assert.deepEqual(s0.scores, { satisfaction:50, professional:50, friendly:50 })
assert.equal(s0.mood, sc.customer.mood); assert.equal(s0.finished, false)
const s1 = choose(s0, sc, 1)                       // 套用 effect、換 mood、跳 next、記錄 history
assert.equal(s1.scores.satisfaction, 65); assert.equal(s1.mood, 'happy'); assert.equal(s1.nodeId, 'n3')
assert.deepEqual(s1.history, [{ nodeId:'n1', choiceIndex:1 }]); assert.equal(s0.history.length, 0)  // 不改原物件
assert.equal(choose(s0, bigPlus, 0).scores.satisfaction, 100)   // 上限
assert.equal(choose(s0, bigMinus, 0).scores.satisfaction, 0)    // 下限
assert.equal(choose(s0, noEffectKey, 0).scores.friendly, 50)    // effect 缺鍵視為 0
const done = choose(s1, sc, 0)                     // next 為 null
assert.equal(done.finished, true); assert.equal(done.nodeId, null); assert.equal(getNode(done, sc), null)
assert.throws(() => choose(done, sc, 0), Error)    // 結束後不可再選
assert.throws(() => choose(s0, sc, 9), RangeError); assert.throws(() => choose(s0, sc, -1), RangeError)
assert.deepEqual(replay(sc, [1, 0]), done)         // replay 等同依序 choose
assert.throws(() => replay(sc, [9]), RangeError)
// starRating 邊界：satisfaction 29→0, 30→1, 59→1, 60→2, 84→2, 85→3, 100→3
// verdict：平均 80→優秀段, 79→中段, 50→中段, 49→低段（三段字串互不相同）
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 實作** `engine.js`，行為如上；`choose` 回傳新物件（`history` 也要複製）。
- [ ] **Step 4: 執行 `npm test`，預期 PASS。**
- [ ] **Step 5: Commit** `feat: add dialogue engine`

### Task 3: Manifest 建置腳本與部署流程

**Files:**
- Create: `scripts/build-manifest.mjs`, `.github/workflows/pages.yml`
- Test: `tests/build-manifest.test.js`

**Interfaces:**
- Consumes: `validateScenario`（Task 1）。
- Produces: `buildManifest(rootDir: string): { manifest: Manifest, errors: string[] }`，由模組匯出；直接以 `node scripts/build-manifest.mjs` 執行時，對 repo 根目錄呼叫它，無錯誤才寫入 `content/manifest.json`，有錯誤則印出並 `process.exit(1)`。
- `Manifest = { scenarios: {id, file, type: 'script'|'ai-chat', title, icon, tag}[], sop: {id, file, title}[] }`；`file` 為相對網站根目錄的路徑（如 `content/scenarios/b-allergen.json`）；SOP 的 `title` 取第一行 `# ` 標題，沒有則用 id；清單依 id 排序。

- [ ] **Step 1: 寫失敗測試** `tests/build-manifest.test.js`，用 `fs.mkdtempSync` 在暫存資料夾建小型 content：

```js
assert.deepEqual(buildManifest(okDir).errors, [])
assert.equal(buildManifest(okDir).manifest.sop[0].title, '過敏原確認 SOP')
assert.ok(buildManifest(badJsonDir).errors.some(e => e.includes('bad.json')))          // JSON 壞掉
assert.ok(buildManifest(idMismatchDir).errors.some(e => e.includes('與檔名不一致')))
assert.ok(buildManifest(missingSopDir).errors.some(e => e.includes('b-allergen.json'))) // 錯誤訊息帶檔名
assert.ok(buildManifest(dupIdDir).errors.length)                                       // id 重複
assert.deepEqual(buildManifest(emptyDir).manifest, { scenarios: [], sop: [] })         // 空資料夾不丟例外
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 實作** `build-manifest.mjs`。讀檔時去除 UTF-8 BOM 再 `JSON.parse`；每個錯誤字串以檔名開頭。
- [ ] **Step 4: 執行 `npm test`，預期 PASS。**
- [ ] **Step 5: 建立 `.github/workflows/pages.yml`**：觸發 `push` 到 `main` 與 `workflow_dispatch`；權限 `contents: read`、`pages: write`、`id-token: write`；步驟依序為 checkout、setup-node（24）、`npm test`、`npm run build:manifest`、`actions/upload-pages-artifact`（path `.`）、`actions/deploy-pages`。測試或驗證失敗時整個流程失敗、不部署。
- [ ] **Step 6: Commit** `feat: add manifest builder and pages workflow`

### Task 4: 四個範例情境與 SOP

**Files:**
- Create: `content/scenarios/{a-serving,b-allergen,c-spice,d-complaint}.json`, `content/sop/{serving-intro,allergen-check,spice-recommend,complaint-response}.md`
- Test: `tests/content.test.js`

**Interfaces:**
- Consumes: `buildManifest`（Task 3）、`engine`（Task 2）。
- 情境標題與 tag：A「送餐與菜色介紹」/音量與語速、B「過敏原與成分突擊」/不熟過敏原、C「辣度與招牌推薦」/推薦話術、D「顧客輕微不滿應對」/客訴預防。
- SOP 第一行為 `# 標題`，內文為條列式要點（範例內容，使用者之後替換）。每個情境至少一個選項帶 `sop`，且指到對應的 SOP。

- [ ] **Step 1: 寫失敗測試** `tests/content.test.js`，對 repo 真實的 `content/` 驗證：

```js
const { manifest, errors } = buildManifest(repoRoot)
assert.deepEqual(errors, [])
assert.deepEqual(manifest.scenarios.map(s => s.id), ['a-serving','b-allergen','c-spice','d-complaint'])
// 每個情境：每個節點 3~4 個選項；最長路徑 3~4 輪；至少一個選項帶 sop
// 最佳路徑（每步選 satisfaction 增加最多者）starRating === 3
// 最差路徑（每步選 satisfaction 增加最少者）starRating === 0
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 撰寫四個情境與四份 SOP**。台詞用自然的繁體中文；B 情境的 `n1` 採用 spec 第 4 節的範例；各選項的 `effect` 調整到最佳路徑 ≥85、最差路徑 <30。
- [ ] **Step 4: 執行 `npm test`，預期 PASS。**
- [ ] **Step 5: Commit** `feat: add sample scenarios and SOPs`

### Task 5: 瀏覽器端載入與進度儲存

**Files:**
- Create: `js/content.js`, `js/storage.js`
- Test: `tests/content-loader.test.js`, `tests/storage.test.js`

**Interfaces:**
- Consumes: `validateScenario`（Task 1）、manifest 格式（Task 3）。
- Produces:
  - `loadCatalog(fetchFn = fetch): Promise<{ items: CatalogItem[], sop: ManifestSop[] }>`，`CatalogItem = { meta: ManifestScenario, scenario: object|null, error: string|null }`。manifest 抓取失敗或不是合法 JSON 時 `throw new Error('manifest-unavailable')`；單一情境抓取失敗或驗證失敗只填該項的 `error`，其餘照常。`ai-chat` 項目不抓檔，`scenario` 為 `null`、`error` 為 `null`。
  - `loadSop(entry: {file: string}, fetchFn = fetch): Promise<string>`。
  - `getBestStars(id: string, storage?): number`（無紀錄或儲存空間壞掉回 0）、`saveBestStars(id: string, stars: number, storage?): void`（只保留較高者、永不丟例外）。`storage` 預設為 `globalThis.localStorage`，鍵名 `rpg-best-stars:<id>`。

- [ ] **Step 1: 寫失敗測試**（以假的 `fetchFn` 與假的 storage 注入）：

```js
// content-loader
assert.equal(items.length, 2); assert.equal(items[0].error, null)
assert.ok(itemWithBadJson.error)  // 情境 404 或壞 JSON 只影響該項
assert.ok(itemWithMissingNext.error.includes('zzz'))
assert.equal(aiItem.scenario, null)
await assert.rejects(loadCatalog(() => Promise.reject(new Error('x'))), /manifest-unavailable/)
await assert.rejects(loadCatalog(async () => ({ ok:false, status:404 })), /manifest-unavailable/)
// storage
saveBestStars('a', 2, mem); saveBestStars('a', 1, mem); assert.equal(getBestStars('a', mem), 2)
assert.equal(getBestStars('a', throwingStorage), 0)   // getItem 丟例外
assert.doesNotThrow(() => saveBestStars('a', 3, throwingStorage))
assert.equal(getBestStars('a', undefined), 0)         // 無 localStorage 的環境（Node）
```

- [ ] **Step 2: 執行 `npm test`，預期 FAIL**。
- [ ] **Step 3: 實作** `content.js`（fetch 路徑相對於頁面，即 `manifest.json` 為 `content/manifest.json`；去除 BOM）與 `storage.js`。
- [ ] **Step 4: 執行 `npm test`，預期 PASS。**
- [ ] **Step 5: Commit** `feat: add content loader and progress storage`

### Task 6: 關卡地圖頁

**Files:**
- Create: `index.html`, `css/base.css`, `css/animations.css`, `css/map.css`, `js/ui-map.js`, `scripts/serve.mjs`

**Interfaces:**
- Consumes: `loadCatalog`、`getBestStars`（Task 5）、`MOOD_EMOJI`（Task 1）。
- Produces: `css/animations.css` 提供 `.mood-happy`（彈跳）、`.mood-worried`（輕微左右晃）、`.mood-angry`（抖動）、`.mood-confused`（歪頭）、`.mood-neutral`（無動畫）、`.fade-in`、`.float-glow`、`.shake`，供後續頁面共用。`scripts/serve.mjs` 以 Node `http` 在 `localhost:8080` 提供 repo 根目錄靜態檔（正確的 `Content-Type`、擋掉 `..` 路徑）。
- 行為：每個情境一張卡片（圖示、標題、tag、已得星級）；點可玩的卡片前往 `play.html?id=<id>`；`ai-chat` 卡片灰階並標示「未開放」；`error` 的卡片顯示「情境檔有問題」與原因；懸停微放大加光暈；卡片依序淡入；manifest 載入失敗時顯示錯誤與「重試」按鈕。版面在手機寬度可用。

- [ ] **Step 1: 實作** 上述檔案。卡片內文字一律用 `textContent`。
- [ ] **Step 2: 驗證** 執行 `npm run build:manifest && npm run serve`，用瀏覽器開 `http://localhost:8080/`：
  - 看到四張卡片、淡入與懸停動畫；
  - 暫時改壞一個情境 JSON，只有該卡片顯示錯誤，其餘正常（驗完還原）；
  - 暫時移除 `content/manifest.json`，看到錯誤訊息與重試按鈕（驗完還原）；
  - 縮到 375px 寬無橫向捲動。
- [ ] **Step 3: Commit** `feat: add scenario map page`

### Task 7: 演練頁

**Files:**
- Create: `play.html`, `css/play.css`, `js/ui-play.js`

**Interfaces:**
- Consumes: `loadCatalog`、`loadSop`（Task 5）、`createSession`、`getNode`、`choose`（Task 2）、`MOOD_EMOJI`、`animations.css`（Task 6）。
- Produces: 打完時導向 `result.html?id=<id>&path=<以逗號分隔的 choiceIndex>`。
- 行為：
  - 讀 `?id=`；缺少、找不到、`error` 或 `ai-chat` 時，顯示訊息與「回關卡地圖」連結。
  - 左側：顧客大 emoji（隨 `mood` 切換並套用對應 `.mood-*` 動畫）、顧客名稱、滿意度條（平滑增減；低於 30 變紅並套 `.shake`）。
  - 右側：顧客台詞逐字出現（打字機），打完才顯示選項；點擊選項後鎖住按鈕、更新表情與分數、顯示下一節點；選到帶 `sop` 的選項時，展開該 SOP 的標題、純文字內容與出處檔名。
  - 手機寬度改為上下排列。

- [ ] **Step 1: 實作** 上述檔案。打字機進行中允許點擊台詞區直接顯示全文；快速連點選項不得重複送出。
- [ ] **Step 2: 驗證**（`npm run serve`）：
  - 完整打完 B 情境，表情、滿意度條與打字機都正常，最後被導向 `result.html`；
  - 選扣分選項時 SOP 錦囊展開，滿意度低於 30 時變紅震動；
  - 開 `play.html`（無 id）與 `play.html?id=zzz` 看到訊息而非白屏；
  - 在 `customer` 台詞暫時放入 `<img src=x onerror=alert(1)>`，頁面只顯示原字串、無彈窗（驗完還原）。
- [ ] **Step 3: Commit** `feat: add play page`

### Task 8: 結算頁

**Files:**
- Create: `result.html`, `css/result.css`, `js/ui-result.js`

**Interfaces:**
- Consumes: `replay`、`starRating`、`verdict`（Task 2）、`loadCatalog`、`loadSop`、`saveBestStars`、`getBestStars`（Task 5）。
- 行為：
  - 讀 `?id=` 與 `?path=`，用 `replay` 重算；`path` 含非整數、超出選項範圍或尚未打完時，顯示「這場演練尚未完成或網址有誤」與前往 `play.html?id=` 與回地圖的連結。
  - 呈現：三顆星依序進場、滿意度條填滿動畫、經驗值數字跳動（經驗值 = 三項分數總和）、三個分數長條圖、`verdict` 評語。
  - 改進建議：列出 `history` 中選了帶 `sop` 且 `effect.satisfaction < 0` 的選項，各自可展開對應 SOP（純文字）。
  - 按鈕：重玩這關、回關卡地圖、下一關（依 manifest 順序，最後一關則隱藏）；進頁時 `saveBestStars`。

- [ ] **Step 1: 實作** 上述檔案。
- [ ] **Step 2: 驗證**（`npm run serve`）：
  - 從 play 頁打完一關到結算頁，星級與動畫正確，回地圖後卡片顯示最佳星級；
  - 重新整理結算頁結果不變；
  - 手動改壞 `path`（`path=9`、`path=a,b`、`path=`）都顯示友善訊息；
  - 在瀏覽器停用網站資料或用無痕視窗，流程仍可走完，只是沒有星級紀錄；
  - 375px 寬版面正常。
- [ ] **Step 3: Commit** `feat: add result page`

### Task 9: 文件與整體驗證

**Files:**
- Create: `README.md`

- [ ] **Step 1: 撰寫 `README.md`**：專案簡介、如何本機執行（`npm run build:manifest`、`npm run serve`）、如何新增情境與 SOP（丟檔案進 `content/` 後 push）、情境 JSON 欄位說明（連到 spec 第 4 節）、部署方式（Pages 來源需設為 GitHub Actions）、repo 公開的提醒。
- [ ] **Step 2: 執行 `npm test`**，預期全部 PASS；執行 `npm run build:manifest`，預期無錯誤。
- [ ] **Step 3: 端到端走查**：四個情境各打一次，檢查桌面與手機寬度；對照 spec 第 1 節的成功標準逐條確認。
- [ ] **Step 4: Commit** `docs: add README`
- [ ] **Step 5: 向使用者確認後才發佈**：說明 push 會讓內容公開，並詢問是否 (a) push 到 `main`、(b) 用 `gh api` 把 Pages 來源設為 GitHub Actions。取得同意再執行，並回報網址。
