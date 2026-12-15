# 洞潜游戏测试约定

## 无头浏览器与 WebGL

- 优先使用真实显卡硬件加速运行游戏，不默认启用 SwiftShader 或禁用 GPU。
- 游戏初始化后，核实并记录游戏画布实际使用的渲染器。在 `?debug` 模式下，可从 `window.__dbg.renderer.getContext()` 获取游戏的 WebGL 上下文，通过 `WEBGL_debug_renderer_info` 的 `UNMASKED_RENDERER_WEBGL` 读取渲染器名称。信息受限时结合浏览器 GPU 诊断信息核对。
- 如果发现 SwiftShader、llvmpipe、WARP 等软件渲染器，先尝试切换到真实显卡。若只能回退到 CPU 或无法确认渲染器，在测试报告中说明，并将功能验证与真实显卡性能结论分开。
