# 外場新人 RPG 訓練場

餐廳外場新人的情境演練網站：在關卡地圖選一個情境，和動畫顧客對話，依你的回答累積滿意度、拿星星，最後看到評分和該複習的 SOP。

純靜態網頁（HTML、CSS、JavaScript），沒有任何套件需要安裝，可直接部署在 GitHub Pages。

## 本機執行

需要 Node.js 22 以上。

```
npm run build:manifest   # 掃描 content/ 並產生 content/manifest.json
npm run serve            # 開啟 http://localhost:8080/
npm test                 # 執行自動測試
```

不能直接用雙擊開啟 `index.html`，瀏覽器會擋掉讀取檔案的請求，請用 `npm run serve`。

## 新增或修改內容

把檔案放進 `content/` 資料夾，再重新執行 `npm run build:manifest`（部署時 GitHub Actions 會自動執行）：

- `content/scenarios/<id>.json`：一個情境一個檔案，檔名必須和檔案內的 `id` 一致。
- `content/sop/<id>.md`：SOP 或 FAQ。第一行 `# 標題` 會當成顯示的名稱。情境選項用 `"sop": "<id>"` 指向它。

情境檔的格式（對話樹、`mood`、`effect`、評分規則）請看 [設計規格第 4 到 6 節](docs/superpowers/specs/2026-11-29-restaurant-rpg-training-design.md)。目前的情境使用季風沙丘菜單上的真實菜名與標示（依 2024 年 5 月的菜單圖片整理）。SOP 的內容是依一般餐飲服務做法與菜單整理的。若某份 SOP 還需要店長確認，可以在檔案裡加一行以「【草稿】」開頭的文字，網站就會在那份 SOP 旁顯示「待確認」標籤；刪掉那一行，標籤就會消失。

**音量練習（目前每個情境只在第一輪出現）：**在選項上加 `"speak": true`，新人選這個選項時會先進入「大聲唸出來」的練習面板，用麥克風量音量，太小聲會出現紅字警告。這只是練習提示，不影響分數，可以跳過；沒有麥克風或不允許時會自動略過。聲音只在瀏覽器裡量音量，不錄音也不上傳。要標的是「說出口的句子」：以括號動作描述開頭的選項（例如「（沒有回應，轉身離開）」）不要標，句尾的括號動作（例如「好的。（轉身離開）」）在練習面板上會自動去掉，只顯示要唸的話；如果只標好的答案，新人會從有沒有練習面板猜出正確選項，所以同一個節點的說話選項要全部標。目前只標起始節點（`start`，也就是每場的第一輪），後面的回合不標，避免練習太頻繁；測試會檢查這個規則。判斷門檻的數字在 `js/volume.js` 最上面，不同麥克風差很多，不準時可以在那裡調整。

建置腳本會檢查每個情境：JSON 是否合法、必填欄位、`next` 和 `sop` 是否指到存在的目標、對話樹有沒有迴圈。有錯誤時會指出檔名與原因，並且不會部署。

## 部署到 GitHub Pages

1. 把程式 push 到 `main`。
2. 到 repo 的 Settings → Pages，把 Source 設為 **GitHub Actions**。
3. 之後每次 push 到 `main`，`.github/workflows/pages.yml` 會執行測試、產生 manifest 並發佈。

> 這個 repo 是公開的：放進 `content/` 的所有內容，任何人都看得到。若是不能公開的公司資料，請不要放進來。

## 結構

```
index.html / play.html / result.html   關卡地圖、演練、結算
js/engine.js     對話引擎：計分、星級、重播（不碰畫面，有自動測試）
js/validate.js   情境檔驗證（建置與瀏覽器共用）
js/content.js    瀏覽器端載入 manifest、情境與 SOP
js/storage.js    最佳星級（localStorage）
scripts/         產生 manifest、本機伺服器
docs/superpowers/  設計規格與實作計畫
```

進度只存在使用者自己的瀏覽器（`localStorage`），換裝置或無痕視窗不會保留；讀不到時網站照常運作，只是不顯示星級紀錄。

## 之後可以加

- 讓音量表現計入分數與結算頁（目前音量練習只是提示，不影響分數）。
- Lottie 或 GIF 角色動畫（只需替換 `mood` 對應的素材）。
- 真 AI 顧客對話關卡（`"type": "ai-chat"`，需要後端代理保管 API key）。
