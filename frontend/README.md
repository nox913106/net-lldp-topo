# 介面原始碼

Vue 3（單檔元件、composition API）＋ vue-router ＋ d3，用 Vite 建置。

**建置結果在 `../static/app/`，而且要 commit**：部署的主機上沒有 Node，升級就是
`git pull`。改了這裡的東西，兩邊要在同一個 commit 裡 —— CI 會重新建置一次比對。

```bash
npm ci            # 照 package-lock.json 安裝
npm run build     # 寫到 ../static/app
npm run dev       # 開發用，http://localhost:5173，API 轉給 127.0.0.1:8000
```

`npm run dev` 需要後端已經在跑，做法見專案的 README「開發用的起法」。

## 東西在哪裡

| | |
|---|---|
| `src/core/live.js` | 即時更新：`useLive(topics, load)`。資料變了就再載入一次，斷線時改用計時器 |
| `src/core/api.js` | `apiRequest`。沒有人點、是推送觸發的請求要帶 `quiet(ctx)`，才不會讓閒置的分頁永遠不登出 |
| `src/core/draft.js` | 表單：正在輸入的東西不會被推送蓋掉 |
| `src/core/i18n.js` | `t('key')`，字典是 `../static/js/i18n.js` 與 `i18n-admin.js` |
| `src/topology/graph.js` | 拓撲圖本身（d3）：佈局、專注、縮放。`TopologyPage.vue` 只跟它說要顯示什麼 |
| `src/pages/`、`src/components/` | 頁面與元件；後台九個分頁在 `pages/admin/` |

登入頁不在這裡（`../static/login.html`）：它要在登入之前就載得到，而
`static/app/` 需要登入。

## 規矩

* API 呼叫寫成 `` apiRequest(`${API_BASE}/…`, apiJson('PUT', …)) ``，網址與方法都要
  看得出來：`tests/test_ui_contract.py` 靠這個確認每個呼叫都有對應的路由。
* 畫面上的字一律經過 `t()`，三種語言都要有。
* 不從外面載入任何東西。管理網段通常連不到網際網路。
