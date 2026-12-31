# 頁面（Vue）

`ui/src/` 是頁面的原始碼，編譯後放在 `static/app/`，**兩邊都要提交**：主機上沒有 Node，升級只是 `git reset`。CI 會重新編譯一次，跟提交的不一樣就不通過。

```bash
cd ui && npm ci          # 第一次
npm run watch            # 開發時：存檔就重新編譯
npm run build            # 提交前
```

## 怎麼分

| 位置 | 內容 |
|---|---|
| `src/base.js` | 文字（`t`）、請求（`get`／`send`）、帳號（`me`、`may`）、時間與數字的寫法、`say()` 提示 |
| `src/live.js` | 即時更新：`useLive(主題, 載入)` |
| `src/start.js` | 把一個頁面放進 `<div id="app">` |
| `src/frame/` | 每一頁都有的：頁首、提示 |
| `src/parts/` | 幾頁共用的元件 |
| `src/<頁>/` | 一頁一個資料夾，`main.js` 是進入點，在 `vite.config.js` 的 `input` 登記 |

每一頁仍是自己的 HTML（`static/*.html`），只載入樣式、翻譯表和 `static/app/<頁>.js`。樣式在 `static/css/`，文字在 `static/js/i18n.js` 與 `i18n-admin.js`，三種語言都要寫。

## 頁面怎麼跟著資料走

1. 任何行程寫入資料庫並 commit 之後，把該主題的計數加一（`app/core/live.py`）。
2. 頁面開著一條 `GET /api/v1/live`，收到「哪個主題變了」，不含內容。
3. `useLive` 重新載入用到那個主題的部分；Vue 只改有變的地方。

```js
const list = useLive(['devices', 'groups'], async how => {
  devices.value = (await get('/devices', how)).devices;      // 一定要把 how 傳下去：它讓舊的請求停下來
});
// list.loading、list.error、list.refresh()
```

- 斷線期間的變更不會漏：每個主題有計數，重新連上時比對。
- 連不上時，每 60 秒（`every`）仍會自己更新一次，頁首的燈會變紅。
- 分頁看不到時不連線，回來時補上；`wall: true` 是給牆上的螢幕，一直連著。
- 自動更新不算有人在使用，不會讓登入永不過期（`wall` 的除外）。
- 表單正在填寫時，不要用新資料蓋掉使用者打的字：把要編輯的內容複製一份。

## 測試

`tests/ui/`，見 `tests/README.md`。先在現有的頁面寫測試、確認通過，再改頁面。
