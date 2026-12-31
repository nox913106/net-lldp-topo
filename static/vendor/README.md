# 第三方前端資源

這個目錄裡的檔案是連同程式一起送出去的，不是執行時才去外面抓。
管理網段通常連不到網際網路 —— 從 CDN 載的話，瀏覽器拿不到檔案，畫面就會缺一塊
而且不會報錯。`tests/test_static_assets.py` 檢查沒有任何介面檔案去外部取用資源。

Vue、vue-router 與 d3 不在這裡：它們打包在 `static/app/` 裡，版本與雜湊值由
`frontend/package-lock.json` 釘住，授權在 `static/app/THIRD-PARTY-LICENSES.txt`。

## fonts/ — Chakra Petch、JetBrains Mono 與 Orbitron

介面主題（`static/css/theme-tactical.css`）用的字型，同樣隨程式送出，
不從 Google Fonts 抓。中文字沒有包含在內，退回系統的 Noto Sans TC。
Orbitron 只用在拓樸圖頁首的時鐘。

| 檔案 | 來源（npm） | 授權 | sha256 |
|---|---|---|---|
| `chakra-petch-latin-600-normal.woff2` | `@fontsource/chakra-petch@5.3.0` | OFL 1.1（`fonts/LICENSE.chakra-petch`） | `a5888696e9eb1b4bbbecc8eb3922b8369f49d4bddb72263e033cbd17f399be76` |
| `chakra-petch-latin-700-normal.woff2` | `@fontsource/chakra-petch@5.3.0` | OFL 1.1 | `ce5095dc1cb200aaa939e38067a0677018d10e9f26ec38cdcf1557ac524fc775` |
| `jetbrains-mono-latin-400-normal.woff2` | `@fontsource/jetbrains-mono@5.3.0` | OFL 1.1（`fonts/LICENSE.jetbrains-mono`） | `14425ba9c695763c1547f48a206b7aa60350a33ae23de09f0407877f3fcd89eb` |
| `jetbrains-mono-latin-700-normal.woff2` | `@fontsource/jetbrains-mono@5.3.0` | OFL 1.1 | `d0d4e818808f2a0ba39b2b09d1989366f63494e295f003c7ef436697378507e8` |
| `orbitron-latin-900-normal.woff2` | `@fontsource/orbitron@5.3.0` | OFL 1.1（`fonts/LICENSE.orbitron`） | `ce87e6a1b1955bbc7b1d2d1c30fb5b53af5e34edb5b93a33e28068054892ef74` |

取法：`npm pack @fontsource/<名稱>@<版本>`，解開後從 `package/files/` 複製，
`package/LICENSE` 存成 `fonts/LICENSE.<名稱>`。
