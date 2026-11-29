# 外場新人 RPG 情境演練平台 設計規格

日期：2026-11-29
Repo：`411332032-ops/2222`（公開）
狀態：待使用者審閱

## 1. 目標與範圍

**目標：** 為餐廳外場新人做一個 RPG 關卡式的情境演練網站，作為期末專案 Demo，呈現老師建議的「情境選擇」與「動畫互動」。

**使用者：** 餐廳外場新人（演練者）、內容維護者（把情境與 SOP 檔案丟進資料夾）。

**成功標準：**
- 新人能從關卡地圖選情境，在動畫畫面中完成對話演練，並看到評分、星級與 SOP 複習建議。
- 維護者只要把新的情境 JSON 或 SOP Markdown 放進 `content/` 並 push，網站就自動多出內容，不需改程式。
- 全站可部署在 GitHub Pages，第一階段不需任何 API key 或後端。

**第一階段（本規格範圍）：**
- 四個情境，各約 3 到 4 輪對話：
  - A 送餐與菜色介紹
  - B 過敏原與成分突擊
  - C 辣度與招牌推薦
  - D 顧客輕微不滿應對
- 腳本式分支選擇（顧客說一句，新人從 3 到 4 個回答中選一個）。
- 輕量動畫：emoji 加 CSS 動畫。
- 評分、星級、SOP 錦囊、結算頁。

**不在第一階段：**
- 麥克風音量波形、語音輸入（之後可當獨立功能加上）。
- Lottie 或 GIF 角色素材（之後只換 `mood` 對應素材）。
- 真 AI 顧客對話（第二階段，見第 9 節）。
- 向量資料庫或 RAG；SOP 資料量小，需要時直接放進 prompt。

## 2. 技術選擇

純靜態網頁：HTML、CSS、JavaScript（ES modules），不使用框架、不需編譯。部署於 GitHub Pages。

**理由：** 最簡單、Demo 穩定、維護者容易改。React 或 Vite 對期末專案偏重；靜態網站產生器對互動遊戲邏輯反而繞路。

**GitHub Pages 的限制與對策：** Pages 不能列出資料夾內容。GitHub Action 在每次 push 時掃描 `content/`，產生 `content/manifest.json`，網站只讀這份清單。

## 3. 資料夾結構

```
2222/
├─ index.html          # 關卡地圖（情境選單）
├─ play.html           # 情境演練畫面
├─ result.html         # 結算頁
├─ css/  js/  assets/
├─ content/
│   ├─ scenarios/      # 一個情境一個 JSON
│   │   ├─ a-serving.json
│   │   ├─ b-allergen.json
│   │   ├─ c-spice.json
│   │   └─ d-complaint.json
│   ├─ sop/            # SOP、菜單、FAQ（Markdown）
│   └─ manifest.json   # GitHub Action 自動產生，不手改
├─ scripts/            # 產生並驗證 manifest 的腳本
├─ tests/              # 核心邏輯的自動測試
├─ docs/superpowers/specs/
└─ .github/workflows/  # push 時產生 manifest
```

## 4. 情境檔格式

一個情境是一棵對話樹：

```json
{
  "id": "b-allergen",
  "title": "過敏原與成分突擊",
  "icon": "🥜",
  "tag": "不熟過敏原",
  "customer": { "name": "王小姐", "mood": "worried" },
  "start": "n1",
  "nodes": {
    "n1": {
      "customer": "請問這道菜有花生嗎？我會過敏。",
      "choices": [
        {
          "text": "應該沒有吧……",
          "effect": { "satisfaction": -20, "professional": -10, "friendly": 0 },
          "mood": "angry",
          "next": "n2",
          "sop": "allergen-check"
        },
        {
          "text": "我先確認成分，請稍等。",
          "effect": { "satisfaction": 15, "professional": 10, "friendly": 5 },
          "mood": "happy",
          "next": "n3"
        }
      ]
    }
  }
}
```

**欄位規則：**
- `id`：唯一，與檔名一致。
- `start`：起始節點。`nodes` 為節點表。
- 節點有 `customer`（顧客台詞）與 `choices`。
- 選項的 `next` 指向另一個節點，或為 `null` 表示情境結束。
- `effect` 三個維度皆為整數，可為負。缺省視為 0。
- `mood`：`happy`、`worried`、`angry`、`confused`、`neutral` 之一。
- `sop`（可選）：對應 `content/sop/<sop>.md`，作為 SOP 錦囊來源。
- 帶 `"type": "ai-chat"` 的情境保留給第二階段；第一階段網站遇到時略過並在卡片標示「未開放」。

## 5. 畫面

### 5.1 關卡地圖（`index.html`）
- 讀 `manifest.json`，每個情境一張卡片，排成關卡路線。
- 卡片顯示圖示、標題、痛點標籤、已獲得的最佳星級（`localStorage`）。
- 動畫：懸停微放大加浮動光暈；顧客 emoji 輕微晃動；進場依序淡入。
- 關卡預設全部開放，解鎖機制為選配。

### 5.2 演練畫面（`play.html`）
- 左側視覺區：顧客大表情、對話泡泡、滿意度條。
- 右側對話區：顧客台詞（打字機效果）、選項按鈕、SOP 錦囊（可展開）。
- 選完選項：顧客表情依 `mood` 切換，搭配彈跳、抖動或閃光 CSS 動畫。
- 滿意度條平滑增減，低於 30% 變紅並輕微震動。
- 選到帶 `sop` 的選項時，彈出對應 SOP 摘要與出處檔名；其他時候可手動展開。
- 手機寬度下改為上下排列。

### 5.3 結算頁（`result.html`）
- 三顆星依序進場、滿意度條填滿、經驗值數字跳動。
- 三個分數的長條圖與一句評語（依分數區間決定）。
- 列出使用者選過的扣分選項與對應的 SOP 或 FAQ 連結。
- 按鈕：重玩這關、回關卡地圖、下一關。
- 最佳星級寫入 `localStorage`。

## 6. 評分規則

- 三個維度：滿意度（即時條）、專業度、親切度；每個情境起始 50，限制在 0 到 100。
- 每個選項的 `effect` 直接加到三個維度。
- 星級依結束時狀態判定：滿意度 ≥ 85 為三星，≥ 60 為兩星，≥ 30 為一星，其餘為零星（需重來）。
- 評分完全由 JSON 決定，不經 AI，結果可重現。

## 7. 模組劃分

- `js/engine.js`：不依賴 DOM 的核心。載入情境、處理選擇、套用 `effect`、跳轉節點、計算星級。可獨立測試。
- `js/content.js`：讀 `manifest.json`、情境 JSON、SOP Markdown，並做執行期驗證。
- `js/storage.js`：`localStorage` 讀寫，包 `try/catch`，讀不到時視為無紀錄。
- `js/ui-*.js`：各頁面的畫面與動畫，只呼叫 engine，不含計分邏輯。
- `scripts/build-manifest.mjs`：掃描 `content/`、驗證格式並產生 `manifest.json`。

## 8. 錯誤處理與測試

**驗證（建置時與執行期各做一次）：**
- JSON 格式合法，必填欄位齊全。
- 每個 `next` 指到存在的節點；每個 `sop` 指到存在的檔案。
- 從 `start` 出發，每條路徑都能到達結束；沒有指向不存在節點的死路。
- 建置時驗證失敗，GitHub Action 失敗並指出檔名與原因，不發佈壞掉的 manifest。
- 執行期遇到壞掉的情境，只在該卡片顯示「情境檔有問題」，不影響其他情境。

**測試：**
- `engine.js` 以自動測試涵蓋：分數累加與上下限、星級門檻邊界、節點跳轉、結束條件。
- `build-manifest.mjs` 以自動測試涵蓋：驗證通過與各種失敗情況。
- 動畫與版面在瀏覽器手動操作檢查，包含桌面與手機寬度。

## 9. 第二階段保留位置：真 AI 顧客對話

- 情境檔 `"type": "ai-chat"`，走獨立畫面模組，不改動腳本式的 engine。
- 需要後端代理（例如 Cloudflare Workers）來保管 API key，因為 repo 為公開且 Pages 只能放靜態檔。
- 評分仍須可預期；AI 關卡的評分方式在第二階段單獨設計。
- 本規格不實作此部分。

## 10. 已知風險與假設

- **repo 目前為公開。** 放進 `content/` 的 SOP 與菜單任何人都看得到；若含非公開資料，需改為私有 repo（GitHub Pages 私有 repo 需付費方案，或改用其他託管）。
- **假設部署於 GitHub Pages。** 若改在其他地方，GitHub Action 以外的部分不受影響。
- **情境文字內容**（四個情境的實際台詞與 SOP）將由我先撰寫範例，之後由使用者替換為真實 SOP。
- **`localStorage`** 只存在使用者瀏覽器，換裝置或無痕視窗會遺失進度；網站在讀不到時照常運作。
