# mf-topomon API 設計文件

## 1. API 總覽

| 端點 | 方法 | 說明 |
|------|------|------|
| `/api/v1/devices` | GET, POST | 設備管理 |
| `/api/v1/devices/{id}` | GET, PUT, DELETE | 單一設備操作 |
| `/api/v1/topology` | GET | 取得拓撲資料 |
| `/api/v1/topology/exclude-rules` | GET, POST, DELETE | 排除規則 |
| `/api/v1/alerts` | GET | 告警列表 |
| `/api/v1/alerts/active` | GET | 活躍告警 |
| `/api/v1/alerts/{id}/acknowledge` | POST | 確認告警 |
| `/api/v1/profiles` | GET, POST | Profile 管理 |
| `/api/v1/profiles/{id}` | GET, PUT, DELETE | 單一 Profile |
| `/api/v1/groups` | GET, POST | 群組列表（含設備數）、建立 |
| `/api/v1/groups/{id}` | PUT, DELETE | 改名／搬移、刪除（設備保留，子群組上移一層） |
| `/api/v1/groups/{id}/devices` | GET, POST, DELETE | 群組成員：列出、加入、移除 |
| `/api/v1/settings` | GET, POST | 設定頁存的 SNMP／發現設定（`settings.json`） |
| `/api/v1/settings/runtime` | GET | `.env` 裡的啟動設定，唯讀（逾時、重試、日誌匯出） |
| `/api/v1/settings/discovery/status` | GET | 網段掃描是否在跑、上次結果 |
| `/api/v1/snmp/test` | POST | 對一個 IP 做 SNMP GET／WALK |
| `/api/v1/snmp/lldp` | POST | 讀一台設備的 LLDP／CDP 鄰居並說明缺了什麼 |
| `/api/v1/discovery/manual` | POST | 從一個 IP 開始手動發現 |
| `/api/v1/collector/status` | GET | 收集器狀態：分片、告警抑制、trap |

---

## 2. 設備 API

### GET /api/v1/devices

列出所有設備

**查詢參數：**
| 參數 | 類型 | 說明 |
|------|------|------|
| `skip` | int | 跳過筆數 (分頁) |
| `limit` | int | 回傳筆數 (0=全部) |
| `status` | string | 狀態過濾 (managed/offline/unknown) |
| `vendor` | string | 廠牌過濾 |
| `search` | string | 搜尋 hostname 或 IP (伺服器端) |
| `sort_by` | string | 排序欄位 (hostname/ip_address/vendor/status/last_seen) |
| `sort_order` | string | 排序方向 (asc/desc) |
| `ungrouped` | bool | 只列出不在任何群組裡的設備 |

**Response:**
```json
{
  "devices": [
    {
      "id": 1,
      "hostname": "Core-1",
      "ip_address": "10.0.0.1",
      "vendor": "cisco_nxos",
      "model": "N9K-C93180YC-EX",
      "firmware_version": "10.2(5)",
      "device_type": "core",
      "parent_device_id": null,
      "status": "managed",
      "cpu_percent": 45.2,
      "memory_percent": 68.5,
      "alert_profile": {"id": 1, "name": "Core Device"},
      "last_seen": "2025-12-10T23:50:00+08:00"
    }
  ],
  "total": 50
}
```

### POST /api/v1/devices

新增設備

**Request:**
```json
{
  "hostname": "Core-1",
  "ip_address": "10.0.0.1",
  "snmp_community": "public",
  "alert_profile_id": 1,
  "auto_discover": true
}
```

---

## 3. 拓撲 API

### GET /api/v1/topology

取得拓撲資料（用於前端的拓撲圖）

**Response:**
```json
{
  "nodes": [
    {
      "id": "1",
      "hostname": "Core-1",
      "ip_address": "10.0.0.1",
      "device_type": "switch",
      "vendor": "cisco",
      "status": "online",
      "cpu_percent": 45.2,
      "memory_percent": 68.5,
      "alert_count": 1
    }
  ],
  "links": [
    {
      "id": "1",
      "source": "1",
      "target": "2",
      "total_bandwidth_mbps": 2000,
      "utilization_in_percent": 45.5,
      "utilization_out_percent": 32.1,
      "status": "normal",
      "port_details": [
        {"local": "Gi0/1", "remote": "Gi0/1", "bandwidth": 1000},
        {"local": "Gi0/2", "remote": "Gi0/2", "bandwidth": 1000}
      ]
    }
  ],
  "last_updated": "2025-12-10T23:50:00+08:00"
}
```

### POST /api/v1/topology/exclude-rules

新增排除規則

**Request:**
```json
{
  "rule_type": "hostname_pattern",
  "pattern": "^AP-.*"
}
```

或

```json
{
  "rule_type": "device_pair",
  "device_a_id": 1,
  "device_b_id": 5
}
```

---

## 4. 告警 API

### GET /api/v1/alerts/active

取得活躍告警

**查詢參數：**
| 參數 | 類型 | 說明 |
|------|------|------|
| `device_id` | int | 過濾特定設備的告警 |

**Response:**
```json
{
  "alerts": [
    {
      "id": 1,
      "alert_type": "link_high_utilization",
      "severity": "warning",
      "hostname": "Core-1",
      "ip_address": "10.0.0.1",
      "device_id": 1,
      "link_id": 1,
      "message": "Link utilization 78.5% exceeds warning threshold 70%",
      "current_value": 78.5,
      "threshold_value": 70,
      "is_active": true,
      "triggered_at": "2025-12-10T23:45:00+08:00",
      "recovered_at": null,
      "acknowledged_at": null
    }
  ],
  "total": 1
}
```

### POST /api/v1/alerts/{id}/acknowledge

確認告警

**Request:**
```json
{
  "acknowledged_by": "admin"
}
```

---

## 5. Profile API

### GET /api/v1/profiles

列出所有 Profile

**Response:**
```json
{
  "profiles": [
    {
      "id": 1,
      "name": "Core Device",
      "description": "核心設備 - 嚴格閾值",
      "thresholds": {
        "link_utilization": {"warning": 60, "critical": 80, "recovery_buffer": 10},
        "cpu": {"warning": 70, "critical": 85, "recovery_buffer": 10},
        "memory": {"warning": 75, "critical": 90, "recovery_buffer": 10}
      },
      "is_default": false,
      "device_count": 5
    }
  ]
}
```

### POST /api/v1/profiles

新增 Profile

**Request:**
```json
{
  "name": "Custom Profile",
  "description": "自訂閾值",
  "thresholds": {
    "link_utilization": {"warning": 75, "critical": 90, "recovery_buffer": 10},
    "cpu": {"warning": 80, "critical": 95, "recovery_buffer": 10},
    "memory": {"warning": 80, "critical": 95, "recovery_buffer": 10},
    "device_offline_retry": 3
  }
}
```

---

## 6. 發現 API

發現主要**不是**透過這個 API 發生的，知道這件事比端點本身重要：

* 收集器每一輪盤點都會從它已經在輪詢的設備的 LLDP/CDP 鄰居往外長
  （設備的 `auto_discover`），
* 排程器會定期掃過設定好的網段（設定頁的「自動發現」）。

留給 API 的只有操作者手動做的那一件事：「從這個 IP 開始，跟著它的鄰居走一
圈」。

> 舊版這裡有 `POST /discovery/start` 與 `GET /discovery/status`（背景工作 +
> job_id）。那是收集器還不存在時的佔位實作 —— `/start` 會 sleep 兩秒然後回報
> 「發現 0 台」，比 404 更糟，因為它看起來像一個答案。已經移除。

### POST /api/v1/discovery/manual

從一個 IP 開始發現。`recursive` 為 true 時，會讀這台的 LLDP/CDP 鄰居表，凡是
有管理位址（或 sysName 查得到 DNS）而且用同一個 community 回應 SNMP 的鄰居
也一起加進來。

同步回答，不是 job：一台 seed 加上它的鄰居，耗時大致是
`(1 + 鄰居數) × SNMP_TIMEOUT` 的上限之內。反向代理的 `proxy_read_timeout`
因此設成 300s（`deploy/nginx.conf`）。

**Request:**
```json
{
  "ip": "192.168.1.1",
  "community": "public",
  "recursive": true
}
```

**Response:**
```json
{
  "success": true,
  "discovered_count": 4,
  "added_count": 3,
  "devices": [
    {"ip": "192.168.1.1", "hostname": "Core-1", "is_new": false},
    {"ip": "192.168.1.11", "hostname": "Acc-1", "is_new": true}
  ]
}
```

`success: false` 時 `error` 會說明原因，最常見的是 seed 根本沒回應 SNMP
（community / 版本 / ACL）。這個端點**不會**回 5xx：發現失敗是一個結果，不是
伺服器錯誤。

---

## 7. 即時推送

### GET /api/v1/events

一條一直開著的回應（Server-Sent Events，`text/event-stream`）。資料庫裡有東西
變了，伺服器就說**哪一類**變了；畫面再去問原本的 REST 端點。事件裡沒有資料，
所以權限與格式仍然只有一個地方在管。

需要登入，任何角色（`viewer` 以上）都可以聽。

| 事件 | 內容 | 什麼時候 |
|---|---|---|
| `hello` | `{"live": true, "build": "3f0c…"}` | 連上時。`build` 是伺服器上那份介面的指紋：跟自己的不同，就是升級過了 |
| `change` | `{"topics": ["alerts", "devices"]}` | 有交易提交。0.25 秒內的合併成一則，每個瀏覽器每秒最多一則 |
| `state` | `{"live": false}` | 伺服器自己跟資料庫的通知斷了（或接回來了）。`false` 的期間畫面改用定時更新 |
| `ping` | `{}` | 15 秒沒有別的事件時。45 秒什麼都沒收到，畫面就當作斷線、重連 |
| `logout` | `{}` | 這個登入結束了：登出、被停用、改角色、被踢出（幾秒內），或閒置過期（最慢 45 秒） |

| topic | 哪些資料 |
|---|---|
| `devices`、`links`、`groups`、`alerts`、`profiles` | 設備、連線與排除規則、群組、告警與確認紀錄、告警設定檔 |
| `metrics` | 只是新的量測值（CPU、流量、最後見到）。每 5 秒最多一次 |
| `collector`、`accounts`、`audit`、`settings`、`notifications` | 收集器心跳、帳號與登入、稽核紀錄、系統設定、通知發送紀錄 |

備份、升級、憑證、健康檢查的結果寫在檔案裡，不在資料庫，所以**沒有**推送：那
幾個後台分頁每 30 秒重問一次，工作進行中則由進度視窗自己問。

**消息怎麼從收集器到瀏覽器。** 收集器與 API 是兩個行程、不共用記憶體（見第 8
節），共用的是 PostgreSQL：

```
收集器／API ──提交 + NOTIFY──▶ PostgreSQL ──LISTEN（每個 web 行程一條連線）──▶ API 行程
                                                                              │
瀏覽器 ◀──────────────── /api/v1/events（SSE）─────────────────────────────────┘
```

* `NOTIFY` 跟資料在同一個交易裡（`app/db/changes.py`），所以回滾的寫入不會通知，
  收到通知時資料一定已經讀得到。寫入的程式不用記得通知：SQLAlchemy 的 session
  自己看得出這次提交動了哪些表。唯一看不到的是 `text()` 寫的原生 SQL，那種地方
  要自己呼叫 `changes.mark()`。
* 用 SSE 而不是 WebSocket：流量只有單向；它是一個普通的 GET，登入檢查、角色與
  反向代理全部照舊適用；斷線由瀏覽器自己重連。
* 漏掉一次通知不會讓畫面一直是舊的：每次（重新）連上都全部重問一次，連線正常時
  底下也還有一個慢的計時器。
* 盤點的時候每台設備各自提交一次，但那只是量測值，所以每個畫面最多 5 秒問一次。
  500 台、5 個畫面同時開著完整地圖，收集期間 API 行程約用一個核心的 3.5%。
* 開發用的 SQLite 沒有 `NOTIFY`：同一個行程的提交直接通知，別的行程的每秒看一次
  `PRAGMA data_version`。

**它讓畫面跟資料庫一樣新，不是跟網路一樣新。** 設備斷線多快被發現，看的是收集器
：快迴圈（`COLLECTOR_FAST_INTERVAL`，60 秒）加上連續幾輪確認，或是 SNMP trap
（`COLLECTOR_TRAP_ENABLED`，見 [CONFIGURATION.md](CONFIGURATION.md)）。

---

## 8. 收集器 API

### GET /api/v1/collector/status

收集器行程自己回報的狀態。

這個端點跟其他端點不一樣的地方：**資料不是這個行程算出來的**。收集器跟 API
是兩個行程、不共用記憶體，而「哪些設備正在確認中」「哪些線被按住」是刻意留在
收集器行程記憶體裡的（`app/core/damping.py`）。所以每個收集器把它正在做的事
寫在自己本來就要續約的 heartbeat 那一列上（`collector_leases.status`），這裡
只是把那些列讀回來、把 id 換成看得懂的名字。

API 行程**不會**用自己的環境變數去填這些值：docker-compose 裡 `ALERT_*` 只設
在 collector 服務上，照自己的環境回答會變成「很有自信地顯示一組沒有人在用的
預設值」。

**Response:**
```json
{
  "reporting": true,
  "sharded": true,
  "shards_configured": 4,
  "shards_reporting": [0, 1, 3],
  "shards_missing": [2],
  "processes": [
    {
      "shard": 0, "shards": 4, "owner": "shard-0-of-4", "live": true,
      "renewed_at": "2026-10-10T19:06:39", "expires_at": "2026-10-10T19:16:39",
      "age_seconds": 12.2,
      "intervals": {"inventory": 300, "fast": 60, "addresses": 3600},
      "damping": {
        "offline_confirm_cycles": 3,
        "link_flap_transitions": 4,
        "link_flap_window": 600.0,
        "trap_requires_poll": true,
        "pending_offline": 1,
        "pending_offline_devices": [{"id": 3, "failures": 2}],
        "flapping_links": 1,
        "flapping_link_ids": [{"id": 1, "transitions": 7}]
      },
      "traps": {
        "listening": 162, "received": 412, "applied": 395, "ignored": 17,
        "dropped": 0, "deferred": 3, "requires_poll": true,
        "known_addresses": 1203, "unknown_sources": ["10.9.9.9"]
      }
    }
  ],
  "fleet_wide": {
    "owner": "shard-1-of-4", "live": true,
    "renewed_at": "2026-10-10T19:06:39", "takeovers": 0
  },
  "damping": {
    "offline_confirm_cycles": 3,
    "link_flap_transitions": 4,
    "link_flap_window": 600.0,
    "trap_requires_poll": true,
    "pending_offline": 1,
    "flapping_links": 1
  },
  "traps": {
    "receivers": 1, "received": 412, "applied": 395, "ignored": 17,
    "dropped": 0, "deferred": 3, "requires_poll": true,
    "known_addresses": 1203, "unknown_sources": ["10.9.9.9"]
  },
  "pending_offline_devices": [
    {"id": 3, "hostname": "core-sw-3", "ip_address": "10.0.0.3", "failures": 2}
  ],
  "flapping_links": [
    {"id": 1, "device_id": 1, "hostname": "core-sw-1",
     "local_port": "GigabitEthernet1/0/24", "remote_hostname": "dist-sw-7",
     "remote_port": "TenGigabitEthernet1/1/2", "transitions": 7}
  ],
  "warnings": [
    {
      "code": "shards_missing",
      "message": "Shard(s) 2 of 4 are not reporting: about 25% of the fleet is not being polled by anyone.",
      "params": {"shards": "2", "configured": 4, "percent": 25}
    }
  ]
}
```

**幾個欄位的意思：**

| 欄位 | 意思 |
|---|---|
| `reporting` | 有沒有**活著的**收集器在回報。false 可能是沒有在跑，也可能是收集器版本比這個欄位舊 —— 那樣它還是在輪詢，只是不會說自己的事 |
| `processes[].live` | 由**資料庫的時鐘**判定（`app/core/lease.py`），不是 API 行程的時鐘 |
| `processes[].age_seconds` | 用 API 行程的時鐘算的近似值，只是給 UI 顯示「12 秒前」用；權威答案是 `live` |
| `damping.<設定>` | 所有活著的行程回報的值。**如果各片不一樣，這裡會是一個陣列**，同時產生一個 `damping_disagree` 警告 |
| `damping.pending_offline` / `flapping_links` | 所有片加總 |
| `pending_offline_devices` | id 已經換成 hostname/IP，並附上「已經失敗幾次」。已經被刪掉的設備不會出現（不會留下一個光禿禿的 id） |
| `traps.known_addresses` | trap 可以比對的位址總數（不是加總：每個接收器都比對整個機群）。等於設備數就表示位址收集沒有生效，見 CONFIGURATION 第 5.3 節 |
| `processes[].intervals.addresses` | 那個行程走訪設備位址表的間隔（秒）。`0` = `COLLECTOR_DEVICE_ADDRESSES` 關掉了，所以「從不走訪」與「每輪走訪」不會長得一樣 |
| `warnings[]` | `code` 給 UI 翻譯用，`message` 是給不認得那個 code 的客戶端的英文退路，`params` 是要代入的數字 |

**警告的 code：**

| code | 什麼時候出現 |
|---|---|
| `shards_missing` | 設定了 N 片但有些號碼沒有行程在回報 —— 那些設備沒有任何人在輪詢 |
| `shards_disagree` | 各行程的 `COLLECTOR_SHARDS` 不一致，會有設備被輪詢兩次、有些完全沒人輪詢 |
| `damping_disagree` | 各片的抑制設定不一致，同一個機群裡的設備判斷標準不同 |
| `trap_unknown_sources` | 有 trap 從不是受管設備的位址送來 —— 幾乎都是 trap 來源位址的問題，見 CONFIGURATION 第 5.3 節 |

---

## 9. 這份 API 與介面的對照

介面呼叫的每一個端點都必須存在 —— 這句話曾經不成立三次（`/snmp/test` 掛在
`/snmp/snmp/test`、`PUT /groups/{id}` 不存在、`/alerts?device_id=` 沒有這個
參數而被靜靜忽略），三次都沒有任何錯誤訊息，只有一個看起來正常但沒作用的
畫面。`tests/test_ui_contract.py` 現在會讀 `static/` 裡每一個 `fetch`，逐一
對照實際註冊的路由。

`GET /api/v1/alerts` 多了 `device_id`（只列那台設備的告警），回應裡每一筆
多了 `hostname`、`ip_address`、`is_suppressed`、`suppress_until`、
`acknowledge_reason`。

允許網段的限制（`enable_subnet_restriction`）由伺服器執行：
`/snmp/test`、`/snmp/lldp`、`/discovery/manual` 對網段外的位址回
`{"success": false, "error": "... is outside the allowed subnets ..."}`，
收集器的鄰居自動發現也讀同一個檔案。
