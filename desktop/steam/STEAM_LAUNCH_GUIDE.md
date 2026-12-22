# 《我来负责惊慌失措 / I'll Handle the Panicking》Steam 上架实操清单

## 1. 拿到正式 AppID 后的 3 处替换

在 Steamworks 后台（`https://partner.steamgames.com/`）支付 \$100 Steam Direct 费用并获得正式 **AppID**（假设为 `XXXXXXX`，Windows Depot ID 通常为 `XXXXXXX+1`）后：

1. 修改 `desktop/steam.config.json`：把 `"appId": 480` 改为你的正式 `AppID`。
2. 修改 `desktop/steam/app_build.vdf`：把 `"AppID"` 和 `"Depots"` 里的 ID 改为正式 AppID / Depot ID。
3. 修改 `desktop/steam/depot_build_win64.vdf`：把 `"DepotID"` 改为正式 Depot ID。

## 2. Steamworks 后台配置项

### A. 启动选项（Installation → General Installation → Launch Options）
- Executable：`CaveDive.exe`
- Operating System：`Windows`
- CPU Architecture：`64-bit only`

### B. Steam 云存档（Application → Steam Cloud → Auto-Cloud）
本项目桌面端已将全部存档、设置、成就档案以独立纯 JSON 文件原子写入 `%APPDATA%\cave-dive\saves\`（不经过 Chromium LevelDB，避免锁文件与损坏）：

| 配置项 | 填写值 |
| --- | --- |
| Root | `WinAppDataRoaming` |
| Subdirectory | `cave-dive/saves` |
| Pattern | `*.json` |
| Operating System | `Windows` |
| Byte Quota per User | `50 MB`（单存档含探索格与日志，50 MB 足够 5 槽位长期使用） |
| File Count Limit | `20` |

### C. Steam 成就（Stats & Achievements → Achievements）
游戏内 8 个主成就 + 8 个隐藏成就已自动对接 `steamworks.js`，请在后台按下列 **API Name** 逐条创建（图标建议 256×256 JPG/PNG，含彩色已解锁与灰阶未解锁两版）：

| 游戏内 ID | Steam API Name | 中文名 | English Name | 隐藏 |
| --- | --- | --- | --- | --- |
| `homeWater` | `ACH_HOME_WATER` | 水面之下 | Beneath the Surface | 否 |
| `firstLight` | `ACH_FIRST_LIGHT` | 微光中的生命 | Life in the Gloom | 否 |
| `reelReturn` | `ACH_REEL_RETURN` | 一线归途 | Thread of Life | 否 |
| `expedition` | `ACH_EXPEDITION` | 分段远征 | Leapfrog Expedition | 否 |
| `crossing` | `ACH_CROSSING` | 另一片天空 | Another Sky | 否 |
| `grottoReturn` | `ACH_GROTTO_RETURN` | 岩缝之后 | Beyond the Rift | 否 |
| `deepReturn` | `ACH_DEEP_RETURN` | 百米归航 | Back from a Hundred | 否 |
| `cartographer` | `ACH_CARTOGRAPHER` | 黑暗中的制图师 | Cartographer of Darkness | 否 |
| `catfishHunter` | `ACH_CATFISH_HUNTER` | 巨型鲶鱼猎手 | Giant Catfish Hunter | 是 |
| `sharkDance` | `ACH_SHARK_DANCE` | 与鲨共舞 | Dancing with Sharks | 是 |
| `strata` | `ACH_STRATA` | 地质年代 | Deep Time | 是 |
| `needle` | `ACH_NEEDLE` | 穿针引线 | Through the Needle | 是 |
| `navigator` | `ACH_NAVIGATOR` | 无光领航员 | Navigator in the Dark | 是 |
| `abyssEmissary` | `ACH_ABYSS_EMISSARY` | 凝视深渊 | Into the Abyss | 是 |
| `whaleLight` | `ACH_WHALE_LIGHT` | 鲸落之境 | Whale Fall | 是 |
| `daylight` | `ACH_DAYLIGHT` | 重见天日 | Daylight Again | 是 |

### D. 商店页高分素材清单（Steam 2× 现行规格）
- 主胶囊（Main Capsule）：`1232 × 706`
- 标题胶囊（Header Capsule）：`920 × 430`
- 小胶囊（Small Capsule）：`462 × 174`
- 垂直胶囊（Vertical Capsule）：`748 × 896`
- 库胶囊（Library Capsule）：`600 × 900`
- 库英雄图（Library Hero，无文字）：`3840 × 1240` PNG
- 库 Logo（透明底）：宽 `1280` 或高 `720` PNG
- 应用图标（App Icon）：`184 × 184` JPG（已生成初版于 `desktop/steam/icon_184.jpg`）
- 快捷方式图标：`256 × 256` ICO（已生成于 `desktop/icon.ico`）
- 实机截图：至少 5 张 `1920 × 1080` 或更高分辨率实机画面

## 3. 构建、打包与 SteamPipe 上传命令

```powershell
# 1. 构建游戏 HTML（每次改动源码后执行）
node build.js
node --check .check.mjs

# 2. 打包 Steam 正式版目录（不含 steam_appid.txt，自动嵌入图标与版本信息）
npm.cmd run package:steam

# 3. 使用 Steamworks SDK 的 steamcmd 上传（先下载 Steamworks SDK）
# 将 <SDK>\tools\ContentBuilder\builder\steamcmd.exe 加入路径或直接执行：
steamcmd +login <你的Steam开发账号> +run_app_build "c:\code\游戏\洞潜游戏\desktop\steam\app_build.vdf" +quit
```

## 4. 提交审核前的必做实测
1. 在 Steamworks 后台把刚上传的 Build 设为 `default` 分支并发布变更。
2. 打开 Steam 客户端，从库里下载安装自己的游戏。
3. **点击绿色「开始游戏」实机游玩至少 5 分钟**（Valve 审核硬性校验：提交审核前 7 天内必须通过 Steam 客户端启动并运行 ≥ 5 分钟）。
4. 实测验证项：
   - `Shift + Tab` 正常弹出 Steam 覆盖界面（Overlay）。
   - 主菜单中英文切换、全屏切换、退出游戏按钮正常。
   - 存档后退出游戏，Steam 客户端显示「云状态：已同步」。
   - 与好友测试 Steam 联机：建房 → 点「邀请 Steam 好友」→ 好友接受邀请进房并同图下潜。
   - 解锁「水面之下」后 Steam 右下角弹出成就通知。
