# 洞潜游戏测试约定

## 游戏内更新日志

- 每次更新游戏都要同步更新游戏内的更新日志。使用 `node tools/updates.cjs` 在 `updates/` 新增一期，以玩家能看懂的方式说明本次变化，保留历史记录。
- 提交和上线前运行 `node build.js`，确认游戏中的更新手记显示最新一期。将改动、新一期 JSON 和生成的 `洞穴潜水.html` 一起提交，用同一份 HTML 部署。

## 无头浏览器与 WebGL

- 优先使用真实显卡硬件加速运行游戏，不默认启用 SwiftShader 或禁用 GPU。
- 游戏初始化后，核实并记录游戏画布实际使用的渲染器。在 `?debug` 模式下，可从 `window.__dbg.renderer.getContext()` 获取游戏的 WebGL 上下文，通过 `WEBGL_debug_renderer_info` 的 `UNMASKED_RENDERER_WEBGL` 读取渲染器名称。信息受限时结合浏览器 GPU 诊断信息核对。
- 如果发现 SwiftShader、llvmpipe、WARP 等软件渲染器，先尝试切换到真实显卡。若只能回退到 CPU 或无法确认渲染器，在测试报告中说明，并将功能验证与真实显卡性能结论分开。
