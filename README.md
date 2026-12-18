# FeltPoker · 德州扑克

一人对战 1 至 8 位电脑对手。完全离线、静音，所有筹码都是游戏内的整数。macOS 应用和单文件 HTML 共用同一套牌桌、规则与电脑策略。

**[下载 macOS 应用](https://github.com/Falix23/FeltPoker/releases/latest/download/FeltPoker-macOS.zip)**　·　**[下载单文件 HTML](https://github.com/Falix23/FeltPoker/releases/latest/download/FeltPoker.html)**　·　[全部版本](https://github.com/Falix23/FeltPoker/releases)

![专业难度下的六人牌桌](docs/table.png)

## 选择版本

- **macOS**　用 Finder 解压 ZIP 后打开「德州扑克.app」。支持 Apple 芯片和 Intel。窗口默认约占屏幕四分之一，拖动边角缩放，按 ⌘0 恢复默认大小。应用使用本地签名，未经 Apple 公证，下载后系统可能提示无法验证开发者。也可以在 Mac 上从源码构建。
- **HTML**　下载并保存 FeltPoker.html，用新版 Safari、Chrome、Edge 或 Firefox 打开。文件内含全部代码和图形，用浏览器调整窗口大小即可。无需服务器。

## 开始游戏

点左上角「新牌局」或顶部的难度名称选择电脑难度、牌桌人数、每人初始筹码和盲注。点击「开始游戏」会重置本场。首次默认为休闲档、6 人桌、每人 2,000 筹码、盲注 10 / 20。

| 电脑难度 | 决策方式 |
| --- | --- |
| 休闲 | 按牌力、位置和胜率模拟行动。电脑有各自的松紧和进攻倾向。 |
| 进阶 | 用 169 类起手牌和位置决定入池范围，参考本场对手的入池、加注和进攻频率。翻牌后按公开行动推测手牌范围，再估算胜率和跟注成本。 |
| 专业 | 在边界牌上按不同概率选择行动。翻牌后用简化的单轮博弈模型，在过牌、跟注、弃牌和不同下注尺度之间选择。 |

每档都只能看到自己的手牌和公开信息。**专业档只提供 GTO 近似策略。** 翻牌前使用人工设定的范围。翻牌后按强度分组，以非负累计遗憾匹配求解一轮决策，后续公共牌通过模拟补齐。多人局把对手合并建模，有对手已全下时采用更保守的策略。模型没有求解完整的无限注多人德州扑克。

- **筹码与下注**　初始筹码可输入 2 到 9,999,999 之间的整数。跟注按钮显示要补的差额，加注按钮显示本轮要达到的总额。从 40 开始点一枚 20，金额就变为 60。
- **牌局与记录**　可调整电脑速度，快进到需要自己行动时，或在弃牌、全下后直接查看结果。「记录」保留本场最近 50 手及当前手牌，包含跟注、加注、摊牌和边池分配。
- **本地设置**　应用与浏览器各自保存难度、桌面设置和倍速。保存取决于本地存储是否可用。退出后不保留当前手牌、剩余筹码和对手统计。

## 从源码构建

直接打开 [web/index.html](web/index.html) 可运行开发版。构建 HTML 和运行测试需要 Node.js 18 或更高版本，无需安装 npm 依赖。构建应用还需要 macOS 和 Xcode 命令行工具。

| 命令 | 结果 |
| --- | --- |
| `node --test tests/*.test.js` | 测试牌型、下注与分池、公开信息隔离、三档策略、简化博弈和单文件打包 |
| `node scripts/bundle.mjs` | 生成可独立运行的 `dist/FeltPoker.html` |
| `./build.command` | 构建并本地签名 `德州扑克.app` |
| `./scripts/release.command` | 运行测试、构建两个版本、验证解压后的应用签名，在 `dist/` 生成 HTML、ZIP 和 SHA256SUMS.txt |

原生窗口在 [native](native) 中，使用 AppKit 和 WKWebView。规则和牌型评估见 [table.js](web/table.js) 和 [evaluator.js](web/evaluator.js)。[bot.js](web/bot.js) 根据难度选择策略，[preflop.js](web/preflop.js)、[ranges.js](web/ranges.js) 和 [subgame.js](web/subgame.js) 分别负责起手牌、翻牌后范围估算和简化博弈。
