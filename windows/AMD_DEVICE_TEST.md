# Windows AMD 真机回归

## 2026-12-25 · 0.2.174 本机模型与 Mac 1.11.0 复核

在 Ryzen 7 7800X3D、RX 7800 XT 上运行打包版。533 项单测、58 组桌面测试、12 组补充检查通过。[Mac 期刊实验](https://github.com/haoyunLi/PaperBridge/actions/runs/51790658231)使用与 1.11.0 相同的应用源码。两端 TranslateGemma 4B 权重摘要相同，Mac 使用 Ollama 0.40.16，Windows 使用 0.40.25。比较原文、分块、请求和输出结构，译文措辞存在差别。

| 操作 | 实测结果 |
| --- | --- |
| 同一份 PLOS 论文第 54–56 段 | 两端都分成 1、1、2 片。Windows 逐段翻译发出 4 次请求。两端全文均为 1 批，0 批失败，都保留 OpenRefine |
| JOSS 的许可条款、正文、代码和标题 | 两端原文相同，许可链接和二级标题保留。Mac 把 Python 导入语句里的两个关键字翻成中文，Windows 保留整段代码且未发出模型请求 |
| 15 页文档的独立全文 | 完成首批后停止、关闭并重开。剩余 7 批续译，最终 8 批均成功。首批译文未变化，导出 Markdown 与保存的全文相同 |
| 混合页笔记 | 文字页、图像页和末尾空白页分别处理。反向查询“磁场”得到 magnetic field。批准术语后得到 magnetic field (B)，重开保留译文和原 PDF |
| Qwen3 4B 摘要 | 15 页文档分 6 批得到 6 条结论和 6 处逐字引文。20 页期刊论文分 11 批得到 6 条结论和 7 处逐字引文，模型输入与 Mac 参考数据一致。检查了引文定位，未验证科学结论 |
| 内存模式和解析设备 | 混合、纯 GPU 和纯 CPU 三次翻译结果一致。校准传真由 DirectML 和 CPU 分别识别出相同的 4 块，耗时 11.27 秒和 12.02 秒。单份小样本不代表普遍速度差异 |

在 `windows` 目录运行 `node tests/live-journal-comparison.cjs` 时默认严格要求 Mac 基准版本。针对已安装的其他运行时，可用 `PAPERBRIDGE_LIVE_OLLAMA_VERSION` 显式指定其版本，报告会注明两端版本是否相同。把 `PAPERBRIDGE_MAC_TRANSLATION_REPORTS` 设为上述实验解压后的报告目录，可在本项和 `node tests/live-structured-journal.cjs` 中直接核对原文、状态与结构。

## 2026-12-25 · 0.2.174 阅读位置回归

- 用 0.2.171 正式便携版升级后的独立阅读档案，在 125%、175%、200%、225%、250% 五档显示缩放下分别冷启动 3 次。15 次均恢复到第 2 页、PDF 缩放 125%，页首偏移与保存值一致。
- 模拟前一页的图像先于页面尺寸提交而增高 120 个逻辑像素。修正前第 2 页跟着移动 120，修正后移动量为 0。另用鼠标拖过两页的交界，保存并重开两页共用的批注。
- 在 250% 缩放、1001 × 500 窗口中，Original 和 Paper 的原文模式分别留有 252 和 209 个逻辑像素的 PDF 阅读高度，两处的外层滚动距离均为 0。另测了包含 OCR 提示的扫描幻灯片，在缩放、窗口变矮、重新拉高及重启后核对末尾可见页面的图像颜色。

## 2026-12-25 · 0.2.172 和 0.2.173 本机检查

- 对 0.2.172 的打包版运行了 533 项单测、58 组桌面操作和 12 组补充检查。九项真实模型与解析测试通过，包括 12 个英译中和 6 个中译英选词样例、并行查词、解释语言与缓存、20 条参考文献的导出和重开、带公式及链接的两种全文翻译、OCR 后端切换与取消。
- 在同一张简短的校准传真上，MinerU 自动选择 RX 7800 XT 的 DirectML，耗时 11.869 秒，CPU 兼容模式耗时 11.740 秒，两次得到的四个块文本完全相同。这个小样本看不出速度优势。另一次运行中取消 OCR 后，相关子进程退出，原文档和原始字节保持不变。
- 0.2.173 在 125%、175%、200%、225% 和 250% 缩放下打开中英文长标题 PDF。切到 Original 后，五个窗口的外层纵向溢出均为 0。250% 的工作区为 1001 × 500，文章标题可显示两行，PDF 可见高度为 252 个逻辑像素，重开回到第 2 页。抽屉开关、多显示器、键盘和最末条笔记另有实测。
- [0.2.170 全新 Windows 安装检查](https://github.com/haoyunLi/PaperBridge/actions/runs/51787521380)使用公开安装程序，在无独显的独立环境中验证向导、取消并重试下载、TranslateGemma 4B 本地推理，以及 MinerU 4.1.7 识别扫描论文。解析工具安装耗时 36.8 秒。

## 2026-12-25 · 0.2.171 本机打包版

- Radeon RX 7800 XT 上运行 `npm run test:live`。TranslateGemma 4B 的显存占用为 2,875,656,764 字节，等于 Ollama 报告的模型加载总量。四个短样例解码速度为每秒 137.8 至 141.3 个 token。检查了统计数字、单位、否定、中文反向翻译、Markdown 公式及相对图片路径。该速度仅反映这组样例。
- 试读内置样稿时，Reader 逐段翻译和查词使用 TranslateGemma 4B，解释与摘要使用 Qwen3 4B Instruct。逐条核对了 6 条摘要引文。重新打开文档后逐段结果和独立全文与关闭前一致。
- 两页图像扫描稿自动选用 DirectML。模拟保存索引失败后重新打开，29 个内容块、6 个资源文件、页码和原 PDF 均可恢复。另一份跨页稿重开后保留 30 个块、4 张图、书签和第 1 至 2 页的原文定位。
- 其中一段模型集成实验的 OCR 译文把 ensemble 误译为「组装」。在隔离副本中指定 ensembling 为「模型集成」、ensemble system 为「集成系统」，选择 Generate New Translation 后两处术语正确。只发出一次推理请求，+1.5、+1.3、0.1–0.4、BERT 与 TriviaQA 均保留。重开后没有再次推理。不同上下文和模型的结果可能不同。
- 可用 `npm run test:live-terminology-retry` 在本机安装的 TranslateGemma 4B 上复查完整操作。该测试在独立资料库粘贴自编样稿，从界面添加术语，验证读取现有译文不会重复推理，明确重新生成会使用新术语，重启后保留结果。
- 其余检查包括 530 项单测、58 组桌面操作、12 组补充检查。另在模拟主记录、最近副本或索引损坏后真实重启应用，确认检查器里的笔记、双语译文与资料库标签能恢复。

## 2026-12-25 · 正式 0.2.170

- [公开下载](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.170)转为正式状态后再次下载并校验了安装包和便携版。大小分别为 124,153,231 字节和 123,948,285 字节。SHA-256 与已验证 GitHub 构建来源的预发布文件相同。两份文件均未做 Authenticode 签名。
- 在 RX 7800 XT 上直接启动便携版，157 毫秒出现解压提示，4.442 秒显示向导。重开后能阅读原 PDF 和提取的文章。扫描件自动使用 DirectML，用时 12.758 秒，得到 4 个 OCR 块和 0 个 PDF 文字块。逐段和独立全文译稿均保留 532 nm，全文保留三次试验后峰值位置没有变化的结论。重开验证通过。
- [五组升级检查](https://github.com/haoyunLi/PaperBridge/actions/runs/51784371782)覆盖安装向导和带互联网来源标记的下载。Windows 仍可能提示确认。本机也从正式 0.2.168 便携版验证了跳过再手动检查、默认自动提醒、主动开启后台下载、离线恢复及文件资源管理器选中下载。原 PDF 的校验值、页码 2、缩放 125%、字号 18、中文标题与标签、术语、书签、双侧笔记和高亮均一致。

## 2026-12-25 · 公开 0.2.168 与 Windows 0.2.170 候选版

- [Windows 0.2.168](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.168) 转为正式发布后，重新下载两款 EXE。安装包 124,147,925 字节，便携包 123,942,978 字节。逐项比对版本、SHA-256、GitHub digest，与预发布实测文件一致。便携版无调试参数启动，207 毫秒出现解压提示，5.339 秒进入向导。125%、200%、250% 显示比例下长标题没有横向溢出。完整书名超出两行时用省略号。
- RX 7800 XT 使用公开便携版拖入中文名的纯扫描样稿。Auto 识别 DirectML，提取用时 13.222 秒，0 个 PDF 文本块、4 个 OCR 块。Reader 与全文译文均保留 532 nm 和未发生变化的含义，重开后内容仍在。
- [公开包安装与升级](https://github.com/haoyunLi/PaperBridge/actions/runs/51780381450)覆盖安装向导、便携版重启与带互联网来源标记的文件。Windows 仍可能要求用户确认。另在[干净的 Windows 环境](https://github.com/haoyunLi/PaperBridge/actions/runs/51783386719)中完成了 Ollama、4B 模型中断重试、MinerU 4.1.7 和 CPU 翻译。
- 从 0.2.156 公开版保留的隔离阅读记录实测自动提醒、主动选择后台下载、重启后恢复下载、跳过此版本、再次手动检查和资源管理器中选中文件。升级后用原记录核对标题、标签、术语、原文和译文的笔记与高亮、书签、字号，以及 PDF 第 2 页的 125% 缩放。
- 版本发布后的几分钟内，GitHub 静态清单曾返回缓存中的 0.2.156，同时分支清单已是 0.2.168。0.2.170 增加缓存命中但未发现更新时的分支复核。若 GitHub API 限流，仍使用已通过格式验证的静态清单。
- 0.2.169 的实机回归覆盖 12 个英译中与 6 个中译英选词样例、段落解释缓存、取消和恢复 OCR。两页扫描件模拟索引写入失败，重开后 29 个内容块、6 个资源文件和两页定位均保留。相同传真样稿在 Auto 和 CPU 兼容模式下识别出的文字相同。

## 2026-12-25 · Windows 0.2.168 与 0.2.169

- 从 [GitHub 0.2.168](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.168) 预发布页面分别下载 Setup 和 Portable，核对大小、版本、SHA-256、GitHub 资产摘要及构建来源证明。两者未签 Authenticode。双击路径下便携版约 213 毫秒显示解压提示、4.565 秒进入向导。再次启动能读取原进程中的文章及 PDF。
- 0.2.169 本地候选包在 RX 7800 XT 上自动使用 DirectML，兼容模式选 CPU。两种模式均从无文本层样稿识别出 4 块内容，并保留 532 nm 数值。分别检验了独立全文翻译、复用 Reader 结果和重新打开。两轮任务不同，不用总时间推算 GPU 加速比。
- 本地六段翻译与并行查词复测中，current 译为「电流」，译文保留 12.5%、14.8%、1.25 V 和 p = 0.08，未把不显著写成显著。关闭后重新打开检查已保存的结果。另一组 Markdown 样稿核对公式、代码、嵌套图链和自动链接。
- 上述结果记录特定构建和样稿。更新清单及下载入口以 [GitHub Releases](https://github.com/haoyunLi/PaperBridge/releases) 为准。

## 2026-12-25 · Mac 1.11.0 与 Windows 0.2.167 候选包

本机 RX 7800 XT，Windows x64。以下是本地构建的实测结果，公开下载另行验收。

- 便携包无需开发服务器、调试端口或启动参数。174 毫秒后显示解压窗口，4.502 秒进入首次向导，按 Esc 退出向导后可再次启动。通过第二次启动打开文章正文和原始 PDF。
- 将没有文字层的光谱样稿以中文文件名拖入便携版。Auto 识别 DirectML，兼容模式显示 CPU。Auto 导入约 11.838 秒，PDF 文本为 0 块，MinerU 识别 4 块。Reader 单独翻译峰值段，全文再跨段翻译，不覆盖该段。两者都保留 532 nm，全文保留三次试验后峰值位置未变。关闭重开后译文和 PDF 校验一致。
- 本地 translategemma:4b 报告显存占用 2,875,656,764 字节。六段正文运行期间取消独立查词再重试，返回「电流」，再次点击命中缓存。对照 [Mac 原生六段测试](https://github.com/haoyunLi/PaperBridge/actions/runs/51776077954)，数字、否定和电学语境正确。另用三段 Markdown、公式、代码、图片、网址和邮件实测独立全文，一次请求完成且无需重试，导出和重新打开通过。
- 从公开 0.2.156 的隔离阅读记录升级。模拟设置、术语及最近文档记录损坏，连续重开两次。中文本地标题、标签、字号、术语、书签、原译文高亮和笔记均在，PDF 仍在第 2 页、125%。28 块中进度按 21 个可译块计，完成 1 块。
- 105 段恢复、磁盘写入失败和跨服务切换用隔离的模拟响应验证。75 个待处理或失败的段落只请求 75 次。切换失败后保留原配置及译文，重试、三次重开和切回本地模型没有新增请求。此项没有调用真实 OpenAI 服务。

[GitHub 全新 Windows 安装测试](https://github.com/haoyunLi/PaperBridge/actions/runs/51779304262) 另用 0.2.167 的安装包验证首次设置。没有独立显卡的运行器用 CPU 下载和运行 4B，取消后继续，翻译温度传感器段落并重开。随后在向导中取消并重试 MinerU 4.1.7 的安装，用扫描样稿确认复用 Reader 的全文结果保留数字和否定含义。此测试在候选版本上进行。

复测时在 windows 目录设置 PAPERBRIDGE_TEST_EXECUTABLE 指向待测打包应用，使用已安装的本机 Ollama 和受管理的 MinerU 工具目录。独立全文和复用 Reader 需要分别检查。

```powershell
$env:PAPERBRIDGE_LIVE_DIRECTML = '1'
node tests/live-ocr.cjs --fax --context
node tests/live-ocr.cjs --fax
node tests/live-parallel-lookup.cjs
node tests/live-structured-translation.cjs --context --tex --autolinks
node tests/resume-105-e2e.cjs
```

## 2026-12-25 · 公开下载与并行查词

从 GitHub 下载 0.2.156 安装包及便携包，核对两者的文件长度、SHA-256 和版本。在本机从便携包正常启动，约 4 秒出现首次引导。使用 RX 7800 XT 和 DirectML 识别不含文字层的中文路径光谱扫描件，约 12.3 秒得到 4 块内容，TranslateGemma 4B 译出「碳膜产生了 532 nm 的峰值。」重开后保留译文。另在[全新 Windows](https://github.com/haoyunLi/PaperBridge/actions/runs/51770247174) 安装公开 Setup，取消后重新安装 MinerU 4.1.7，下载 4B 模型并用 CPU 完成扫描件翻译。

在 0.2.162 打包版翻译六段英文时，选中第四段电学句子中的 current。取消查词，再按 Ctrl+Shift+T 得到「电流」，此时正文仍在翻译。再次点击查词，命中缓存。真实 Ollama 共收到两次选区请求，包括已取消的第一次。报告模型占用显存 2,875,656,764 字节。正文译文保留 300 K、1.25 V 和 p = 0.08，关闭再打开后六段译文逐字一致。[复测脚本](tests/live-parallel-lookup.cjs) 通过 `npm run test:live-parallel-lookup` 运行，需要已安装并启动本机 Ollama 以及 `translategemma:4b`。设置 `PAPERBRIDGE_TEST_EXECUTABLE` 可指定解包后的程序。

## 2026-12-25 · 解析器切换、跨页翻译与恢复

在 0.2.163 打包版用同一张光谱扫描件比较两种方式。RX 7800 XT 的 Auto 选择 DirectML，耗时 12.636 秒。兼容模式使用 CPU，耗时 11.287 秒。两次识别文本相同。耗时包括启动解析器，这个单页样本不足以判断长论文的相对速度。[设备切换](tests/live-ocr-device-switch.cjs)

- 中途取消实际 OCR 后没有残留子进程，原论文和源文件都保持不变。导入 2 页 ResNet 扫描件时故意使资料库索引写入失败，重新加载窗口并重开后，29 个内容块、页码映射和 6 个资源文件均保留，资源和原 PDF 逐字节核验通过。[取消](tests/live-ocr-cancel.cjs) · [恢复](tests/live-ocr-save-recovery.cjs)
- 对 BERT 的两页扫描件跨页重建段落，保留 TriviaQA 与 0.1–0.4 F1。分别从该段跳转到原 PDF 两页，再返回查看译文。模型曾将 ensemble system 译成「组装系统」。将同一段粘贴到新论文，保存 ensembling、ensemble system 和 finetuning data 三个术语，重译后采用「模型集成」「集成系统」「微调数据」。重启后保存的结果不变。[跨页翻译](tests/live-ocr-continuation.cjs) · [术语操作](tests/terminology-e2e.cjs)
- 在设置中修改 Ollama 路径，不点刷新。实际 HTTPS 本地代理收到模型清单请求，4B 完成翻译，重启保留结果。[本机端点](tests/live-local-endpoint.cjs)

## 2026-12-25 · 图片后面的实验结果

0.2.164 打包版以一段并列的两张图和下一段图文混排的实验结果为输入。两张图各自显示 Panel A、Panel B，下一段以括号结尾的英文被识别为可译正文。TranslateGemma 4B 收到 1 次请求，输入不含内嵌图片数据。结果保留原图片和「在 300 K 下，能量增加了 12.5% (p = 0.05)」。重开后两张图的图注都可见。

## 2026-12-25 · 公式保护与摘要核对

在含 TeX 公式、行内代码和链接的样本上，0.2.164 的 TranslateGemma 4B 漏掉剂量反应公式的占位符。阅读器拒绝了残缺结果，需要点击一次重试，整篇共发送 7 次生成请求。0.2.165 遇到仅缺一个标记且其余标记仍按顺序时，本机 Ollama 自动用短标记保留整句重试一次。相同样本实际调用 4 次，无需手动重试。重开阅读器后保留 3 个公式、代码和 3 个链接。自动补救不适用于 OpenAI。[真机操作](tests/live-structured-translation.cjs) · [严格校验与取消](tests/markdown-lookup-recovery-e2e.cjs)

在 0.2.164 上从原 PDF 导入 20 页论文，Qwen 3 4B Instruct 与 TranslateGemma 4B 在 RX 7800 XT 上处理 11 批输入，与 Mac 1.10.0 的批次逐段核对一致。约 122 秒后保存 6 条主张。逐个点击 8 处引文，均跳到唯一的对应原文。此项核对引文原文和定位，不评价主张是否成立。[真机摘要操作](tests/live-summary.cjs)

## 用原文核对段落解释

原生 Mac 1.10.0 在同一个段落依次用英文解释、重复解释、改用简体中文、切回英文，真实 4B 模型共收到两次请求。Windows 0.2.158 仅前两次点击就发出两次请求。0.2.159 用原文、解释语言、服务和模型确定能否复用；单独的「Generate new explanation」可以重新生成。对已保存的在线解释，关闭本次云端授权后仍可查看。[Mac 操作与模型计数](https://github.com/haoyunLi/PaperBridge/actions/runs/46157540435) · [段落操作回归](tests/reader-actions-e2e.cjs) · [在线权限回归](tests/openai-settings-e2e.cjs)

电压例句的原文写作 300 K、1.25 V 和 p = 0.08。较早的 Windows 4B 中文解释写成「300 摄氏度」，原生 Mac 4B 写作「300 度」。这两处错误都来自解释，单独的翻译动作保留了开尔文。Windows 的段落解释现只提交一次原文，并要求保留单位符号。对 300 mK 预处理、25 °C 测量的第二个例句，本地 4B 曾省略测量温度，甚至把「电阻未改变」说成「电阻为 0 Ω」。阅读器会把识别到的两侧量值差异列在可展开的「Compare measurements with the source」下。这个比较覆盖常见单位及部分中英文名称，不能判断整段推理是否正确。[量值比较回归](tests/explanation-measurements.test.cjs) · [本机操作脚本](tests/live-paragraph-explanation.cjs)

用从 GitHub 下载的 0.2.156 便携版创建旧论文和中文解释，再在同一工作区打开 0.2.159 打包版。旧解释逐字恢复，普通打开产生 0 次模型请求。展开核对显示原文 `300 K`、旧解释「300 摄氏度」。主动重算产生 1 次请求，得到 300 K、1.25 V 和 p = 0.08。两种显示器缩放（125%、200%）都可以用 Enter 展开、空格收起核对项，面板及整窗横向溢出均为 0。

另用同机相同输入实际对比两个解释模型。TranslateGemma 4B 的输出保留了 300 mK 和 25 °C，同时添加原文没有的 0 Ω，阅读器在「In the explanation」列出 0 Ω。本地 `qwen3:4b-instruct` 保留了两处温度、12 分钟及电阻未变化，未添加电阻读数。两个模型各自重复四次语言切换操作，模型请求数均为 1、0、1、0；主动重算后再点普通解释，为 1、0。重开阅读器仍能显示各自的解释。

## 同机独显、核显和 CPU

在 Ryzen 7 7800X3D 主机上，0.2.158 打包版用同一份 TranslateGemma 4B 权重和同一段英文，分别通过默认 RX 7800 XT、仅 CPU、单独启用的 Radeon 核显完成翻译。三次都得到「在 300 K 下，平均电压为 1.25 V。这种差异在统计上不显著 (p = 0.08)。」RX 7800 XT 使用 ROCm。仅允许核显时，Ollama 0.40.16 默认回退到 CPU，模型显存记录为 0。只在另一个临时服务启用集成显卡后，日志明确列出 Vulkan 的 AMD Radeon(TM) Graphics、`type=iGPU` 及 35/35 层已加载。该服务使用共享内存，这块核显的专用显存是 512 MiB。

随后用核显连续翻译三个完整段落并重启阅读器。三个结果均成功恢复，分别保留了每小时记录温度、效率从 12.5% 提高到 14.8% 且未建立因果关系、以及带 p 值的电压结果。可用 `node tests/live-large-model.cjs --installed-4b --vulkan-igpu 1` 复测本机；数字是本机 Vulkan 枚举的设备编号。测试在独立端口启动 Ollama，退出时关闭该实例。用 `--cpu-only` 可在同一台机器核对 CPU 路径。另在 0.2.159 打包版从 Settings → Models 读取实际运行状态，独显显示 GPU 2.7 GiB、核显显示 GPU 2.8 GiB，CPU 路径显示仅 CPU，均恢复了三个段落的译文。[真机回归脚本](tests/live-large-model.cjs) · [Ollama 硬件说明](https://docs.ollama.com/gpu)

## 清除数据后用同一篇论文重译

在 0.2.158 打包版上，用 4B 翻译 emcee 论文第 17 段后再次点普通翻译，模型请求数是 1、0。打开「清除所有保存数据」，归档 PDF 复选框默认未选。清除后原文件和归档副本的 SHA-256 都保持一致。重新导入同一文件、用同一模型和语言再点两次，请求数重新从 1、0 开始。再次清除时勾选归档 PDF，副本移除，原文件仍可读取且 SHA-256 一致。[归档副本清除回归](tests/archive-cleanup-e2e.cjs)

## 重复翻译同一段

在 RX 7800 XT 上对同一段连续点两次「Translate This Paragraph」。0.2.157 第二次又发送了一次 Ollama 请求；0.2.158 复用成功译文，第二次没有发送模型请求。变更段落模型后重译同一段，会使用新模型。用户也可以从段落菜单选择「Generate New Translation」，主动替换已保存的结果。原生 Mac 1.10.0 在同一句上依次翻译、重复翻译、保存匹配术语后翻译、移除术语后再翻译，四次操作合计发出两次真实 4B 生成请求。本机 Windows 用同一段落和术语逐步计数，分别发送 1、0、1、0 次请求，再点「Generate New Translation」发送 1 次，随后普通重译再次为 0。[Mac 模型请求记录](https://github.com/haoyunLi/PaperBridge/actions/runs/46154884528) · [Windows 段落操作回归](tests/reader-actions-e2e.cjs) · [术语变更回归](tests/terminology-e2e.cjs)

## 中文选词译回英文

在 RX 7800 XT 上把 Reader 的原文设为简体中文、译文设为英文。0.2.156 的 4B 将十二克样品的「质量」译为 `weight`，也把选区「置信区间」以外的 95% 带入译文。0.2.157 的打包版使用同一权重，两轮均能把样品质量译为 `mass`、论文质量译为 `quality`。功率、电流和样本量分别得到 `power`、`Current` 和 `sample size`。四处用鼠标双击，两处用鼠标拖选。

「置信区间」第一次仍得到 `95% confidence interval`。阅读器检测到百分数来自周围的句子，再用精确选区做一次本地翻译，返回 `Confidence interval`。其余五例各用一次请求。英文到中文的十二例在此版本也逐例复测通过。[中文例句](tests/mac-parity/selection-terms-reverse.json) · [真机操作脚本](tests/live-selection-terms.cjs)

同样的六个例句在 Intel Mac 上由 1.10.0 原生选区操作提交，使用相同的 4B 权重，两处「质量」均返回 `Quality`，其余四例符合预期。在 Windows 的已生成译文中再拖选「质量」和「置信区间」，也能按译文所在句子查回英文。[Mac 原生六例](https://github.com/haoyunLi/PaperBridge/actions/runs/46153545994)

段落翻译另有模型差异。测量干燥样品的例句中，TranslateGemma 4B 写作「研究人员使用分析天平测量干燥样品。结果为十二克」，即使保存 `mass → 质量` 也省略了质量。通过 Settings → Models 把段落模型换成本机已有的 `qwen3:4b-instruct`，保留 4B 用于查词，再单独重译，得到「研究人员使用分析天平测定了干燥样品的质量，结果为十二克」。拖选此处的「质量」，4B 返回 `mass`。

## 长路径下从首次引导安装 OCR

在这台 RX 7800 XT 上，从空工具目录点击「Install MinerU」，0.2.155 在构建 `jieba` 时报告文件名过长。缩短构建路径后，解析器可以安装和识别显卡，但 Python 在实际解析扫描件时仍找不到已安装的深层模块。0.2.156 给构建缓存建立临时短路径，并为解析器自己的 Python 环境提供可访问长文件名的导入路径。已安装的环境可以直接复用。[安装回归](tests/setup.test.cjs) · [解析器环境回归](tests/mineru-discovery.test.cjs)

用最终打包版重新从空目录开始。在依赖安装期间点击「Cancel setup」，等待按钮重新可用，再次点击「Install MinerU」。两次操作共约 72 秒，应用自动选中 RX 7800 XT 的 DirectML。未手填解析器路径。随后从引导直接打开没有文字层的传真扫描件，MinerU 提取了 4 个内容块。4B 将峰值译为「碳膜产生了532 nm处的峰值」，并保留了三次试验后峰值位置没有变化的结论。Ollama 报告 2,881,948,220 字节显存。另一份此前已安装但导入失败的长路径环境，升级后也成功打开同一扫描件。[首次安装与扫描件验收](tests/live-ocr.cjs)

## 双击单词与拖选术语

在 RX 7800 XT 上用打包版的 Reader 打开包含多义词的英文段落，使用本地 TranslateGemma 4B 翻译选区。Windows 双击会把词后的空格一起选中。0.2.154 对精确文字范围能区分六个单词样例，用鼠标双击时却将两处 `bank` 都译为「银行」，两处 `cell` 都译为「细胞」，两处 `current` 都译为「当前」。

0.2.155 在同一台机器上用鼠标双击，六处分别得到「河岸／银行」「电池／细胞」「电流／当前」。拖选临床论文与车辆悬架中的 `control arm`，分别得到「对照组／控制臂」。视频编码与物理语境的 `reference frame` 分别得到「参考帧／参考系」。另外两处 `confidence interval` 和 `sample size` 返回「置信区间」与「样本量」。12 次操作各使用一次本地请求，Ollama 报告模型占用 2,881,948,220 字节显存。[鼠标操作测试](tests/live-selection-terms.cjs) · [完整英文例句](tests/mac-parity/selection-terms.json)

同一模型权重在 Intel Mac 的原生 1.10.0 阅读器中，对前六个单词依次返回「银行／银行」「细胞／细胞」「电流／电流」。扩展到同一组 12 个例句后，Mac 的两处 `control arm` 都返回「对照组」，两处 `reference frame` 分别返回「参考框架」与「参考坐标系」。Windows 用双击和拖选连续跑了三轮，36 次均返回样例预期的词义。Mac 测试通过原生选区操作提交精确位置，在 CPU 上运行；这组结果仅描述所列例句。[Mac 原生十二例记录](https://github.com/haoyunLi/PaperBridge/actions/runs/46150531170)

## 恢复被本地模型中止的翻译批次

15 页《Attention Is All You Need》的 PDF 文字层全文翻译中，TranslateGemma 4B 在一个 4,382 字符的批次上返回 `prediction aborted, token repeat limit reached`。保留旧版生成的失败存档，在 0.2.148 候选版点击「Resume unfinished batches」。应用按短段重新翻译这个批次，约 111 秒后保存了 1,934 字符的结果。随后停止任务并重开，译文逐字一致。Ollama 报告显存占用 2,881,948,220 字节。

译文保留了 28.4、41.8、3.5、BLEU 和 WMT，开头授权声明里仍有重复的英文 `hereby hereby`。这一批的数值与恢复操作已经核对，术语和措辞仍需阅读时复核。[本地重试分段](src/connectedTranslation.mjs) · [回归测试](tests/connected-translation.test.cjs)

随后从已恢复的第一批继续，余下十批耗时 14 分 41 秒。重开应用后，全部 11 批均已完成，第一批译文与继续前完全一致。「Full Translation Markdown」导出了 20,540 字符。便携导出包包含相同的译文正文、与原件 SHA-256 相同的 PDF，以及 15 张可由 Markdown 打开的页面图。逐一核对了 39 个直引原文块，包含编号 1–40 的参考文献。抽查训练集大小，4B 将 `4.5 million sentence pairs` 译为「450 万个句子对」，将 `36M sentences` 译为「3600 万个句子」。[全文翻译实测入口](tests/live-connected.cjs)

同一台机器上，使用打包的 0.2.148 打开练习论文。4B 完成了段落、选区和全文翻译，Qwen3 4B Instruct 生成了解释和摘要。摘要包含 6 条可追溯引文，已逐条在所标原文段落中找到。重开应用后核对了全文、摘要卡片和段落译文。[练习论文实测](tests/live-local.cjs)

另从全新的论文翻译存档开始，第一批完成后停止并退出，重开后继续余下 10 批。11 批均有中文译文，应用内导出的 20,346 字符与保存的全文逐字相同，全程约 16 分 27 秒。对声明中的 `hereby grants permission` 保存首选译法「特此授权」后，在 Reader 重新翻译了这一段。默认段落译文还含英文 `hereby`，这次得到「谷歌特此授权」。重开后段落译文仍在，先前的独立全文草稿保持原样。

## 打包版的十五页论文导入

在 RX 7800 XT 上从 Open PDF 导入 15 页《Attention Is All You Need》。MinerU 4.1.7 自动选择 DirectML，56.8 秒后得到 167 个 MinerU 内容块，另保留了 207 个 PDF 文字层内容块。检查了 Reader 中的正文和 Original PDF 中实际绘制的页面。显式设备回归会核对正在运行的 EXE 路径与打包状态。[论文导入实测](tests/live-mineru.cjs)

## 公式和链接在全文翻译后仍可使用

在 RX 7800 XT 上用打包的 Windows 0.2.146 和 TranslateGemma 4B 翻译含行内与独立公式、代码、图片链接、网址和邮箱的英文 Markdown。导出的译文保留了受保护的原文标记。重开后检查了公式的 TeX 内容与显示方式，以及三个链接的实际目标。Ollama 报告显存占用 2,881,948,220 字节。[实测入口](tests/live-structured-translation.cjs)

## 多个窗口区域同时检查解析器

在同一个打包版会话同时发起四次相同的解析器检查。使用相同的测试条件模拟 Auto 检查失败，原先实际启动了四次 Auto 检查和四次 CPU 检查。修改后各一次，四个请求都拿到已核验的 CPU 结果。检查完成后可重新检测，切换后端、换命令路径和修复安装分别重新判断。[共享检查与安装回归](tests/setup.test.cjs)

## Auto 检测失败时保留扫描件 OCR

在 RX 7800 XT 机器上，只模拟了 MinerU 的 Auto 设备报告失败。打包版随后用已安装的 MinerU 4.1.7 实际检查 CPU，并以 CPU 模式完成同一张校准扫描件的 OCR。正文包含“532 nm”和三次试验后峰位未变的句子，归档 PDF 与原文件逐字节一致。用户的后端仍为 Auto，下次检查会再次尝试显卡。手动选择 CPU 或 CPU 检查也失败的情况另有回归覆盖。[设备选择回归](tests/onnx-runtime.test.cjs)

## GitHub 便携版首次启动时识别双 AMD 显卡

用 GitHub 0.2.140 便携版创建空白阅读配置，指向本机实测所用的已安装工具目录，未填写解析器命令路径。首次引导识别出已运行的 Ollama 和已安装的 TranslateGemma 4B，按 63 GiB 系统内存和 RX 7800 XT 的 16 GiB 独立显存建议 12B。高级设置同时列出 512 MiB 的 AMD 核显。重新检测后，MinerU 4.1.7 仍报告 DirectML 使用 RX 7800 XT。完成引导、退出并重开后，应用直接进入阅读工作区。[公开便携版](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.140)

## GitHub 便携版的光谱术语与否定句

从 GitHub 下载的 0.2.138 便携版在本机 RX 7800 XT 上运行 TranslateGemma 4B。通过正常粘贴入口导入两段英文，并分别点击 Translate Paragraph。第一段采用保存的术语“谱线宽度”，保留了 77 K、0.08 nm、1.25 mA 和 2.50 mA，也保留了峰中心没有移动的结论。第二段译为“对照组在 532 纳米处未检测到任何信号。 12.5% 的差异并不能证明因果关系。”两次推理均报告 2,881,948,220 字节显存占用。这两段分别用时 12.7 秒和 4.5 秒。关闭并重启同一个公开 EXE 后，译文与书签都已恢复。[实测的 Windows 发布版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.138)

## 同一张 Group 4 传真在 DirectML 和 CPU 上的结果

0.2.133 在 Parsing 设置显示与当前选项对应的实际解析设备。RX 7800 XT 上，Auto 显示 DirectML，切换兼容模式后显示 CPU。每次重启再打开同一张碳膜校准传真，都得到四个相同的内容块，记录 532 nm 峰值、三次重复后的峰位和图像。两次导入分别是 13.3 秒和 12.6 秒，属于这一张扫描件的单次测量。[实机设备切换](tests/live-ocr-device-switch.cjs)

## 实际停止 20 页论文解析

在读着另一篇带书签的论文时，拖入 20 页 PDF，用本机安装的 MinerU 开始解析并点击取消。0.2.132 中，这次作业的 mineru-kit.exe、conhost.exe 和 python.exe 均已退出。之前打开的论文继续显示，书签和输入 PDF 字节保留。[设备测试](tests/live-ocr-cancel.cjs)

## 隔着传真和空白页的光谱读数

RX 7800 XT 上从 0.2.131 原文区选中第 2、5 页，184 个字符与 PDFKit 复制结果逐字一致。TranslateGemma 4B 在本地译出预热 10 分钟、三个独立实验和首尾两次 12 的读数。模型使用 2,881,948,220 字节显存，默认将 counts 译作“次”。扫描页和空白页没有混入这段原生选文。[选文、旧笔记和译文验证](tests/pdf-select-all-e2e.cjs)

## 公开便携版自动更新

在 RX 7800 XT 这台电脑上实际启动 GitHub 发布的 0.2.119 便携版，它自动发现 0.2.125。点击提示后，应用下载 123,905,821 字节，校验 SHA-256 和 GitHub 构建证明。Windows 保留互联网下载标记。打开下载好的 0.2.125 后，原论文、书签和中文译文仍在。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.125)

## 四页光谱仪记录的选区翻译

0.2.126 全选四页原 PDF 后，RX 7800 XT 上的 TranslateGemma 4B 保留了两次读数 12、实验温度 298 K 与 77 K、波长 633 nm 和峰移 2 nm。默认译法把探测器的「12 counts」写成「12 次」。在同一份原文上选中 counts，保存首选译法「计数」，再次全选并翻译，首尾两处都改为「12计数」。Ollama 报告 2,881,948,220 字节模型显存。[真机选区与术语回归](tests/pdf-select-all-e2e.cjs)

## 20 页全文摘要与六条证据

0.2.123 在 RX 7800 XT 重新导入《Good Enough Practices in Scientific Computing》，用本地 Qwen3 4B 和 TranslateGemma 4B 完成 11 批摘要，耗时 217 秒。六条引文逐字匹配原文，点击各条分别到达第 32、50、57、93、133、183 段，导出后仍保留来源。Ollama 报告两个模型分别在显存中占用 3,180,247,121 和 2,881,948,220 字节。[可重复的设备测试](tests/live-summary.cjs)

## 旋转页上的红色谱线

0.2.116 在本机从旧版有波长笔记的光谱仪记录恢复出新副本。4B 将 “At 298 K the red line appeared at 633 nm.” 译成「在 298 K 下，红色线出现在 633 nm。」。重启后核对了温度、波长、译文与书签，并通过新旧笔记分别定位原 PDF 第二页的选区。[旋转页真机回归](tests/rotated-pdf-e2e.cjs)

## 双向文字与波长单位

0.2.115 在 RX 7800 XT 机器上读取包含希伯来语、阿拉伯语、英文与中文的四段记录，4B 将「参考信号在 532 nm 处保持不变。」译成 “The reference signal remained constant at 532 nm.”，重开后数值、单位和译文均保留。Paper 和 Reader 中的引文编号、数值、单位及标点的视觉顺序均与原生 Mac 读数一致。[读者操作回归](tests/writing-direction-e2e.cjs)

## 竖排日文校准记录

在 RX 7800 XT 上用 0.2.113 打包版导入两页竖排记录，留下书签和对照笔记。0.2.114 从同一原 PDF 创建的新副本准确分出五列日文和三行横排文字，全部对应 Mac PDFKit。4B 将「三回の測定でピーク位置は変化しなかった。」译成 “The peak positions did not change across the three measurements.”。用鼠标在原页纵向划选「三回の測定」并保存笔记，再从右列拖到中列记录跨列笔记。重开后，译文、原页笔记和 Reader 书签均可读取，旧副本的三段文本和原有批注仍在。[打包版测试](tests/vertical-pdf-e2e.cjs)

## 长论文文件名下的真实译文导出

0.2.113 在 RX 7800 XT 上导入含长文件名的三页英中记录，4B 将 “The reference signal remained constant.” 译成「参考信号保持不变。」。同次读取 Ollama 报告显存 2,881,948,220 字节。此译文出现在单独保存的译文、双语和分析版，原文版保留原文。四个默认文件名各不相同，导出的原始 PDF 与导入文件逐字节相同。另用 20 页期刊论文比对 Mac 参考的 208 个已译段落。[四种导出](tests/export-names-e2e.cjs) · [期刊论文资源包](tests/pdf-journal-export-e2e.cjs)

## 实验记录的提取质量检查及 PDF 副本取消

RX 7800 XT 机器上的 0.2.112 打包版对 46 段实验记录给出 43 处提示。列表前 40 条、双语跳转、列表外段落的对照、修正及重启后的书签均经过桌面操作。重新提取时取消可以释放尚未保存的归档，重试成功后可正常读取该副本。另用公开 0.2.107 创建含既有笔记的三页论文，从新副本恢复第 2 页后，本机 4B 将原文译成 “After three repeated measurements, the peak position remained unchanged.”，旧论文的译文和批注仍可从资料库读取。[质量检查](tests/quality-review-e2e.cjs) · [既有论文恢复与翻译](tests/mixed-cid-recovery-e2e.cjs)

## ResNet 原论文配色和跨栏译文

在 RX 7800 XT 电脑的 0.2.111 打包版中打开原始十二页 ResNet 论文，核对第 4 页图 3 的六处填色，Windows 与 PDFKit 的 sRGB 通道差均为 1。再用 TranslateGemma 4B 翻译第 12 页表 14 两侧的跨栏段落，译文保留了 VGG、33.1%、13.3%、11.7% 和 14.4%，重开后逐字一致。Ollama 报告显存占用 2,881,948,220 字节。[图 3 和表 14 测量](tests/resnet-table-e2e.cjs)

## 风格说明实际进入模型的内容

0.2.110 打包版在本机保存了含十个「👩‍🔬」的 1,995 字风格说明（2,035 个 UTF-16 码元）。关闭重开后，4B 实际收到完整的 “Translate peak as 谱峰. Keep 532 nm.”。模型将 “The peak remained at 532 nm.” 译成「该峰值保持在 532 纳米。」，保留了数值和物理单位，但本次没有采用指定词「谱峰」。重开后读到相同译文，未再次发起推理。这个案例区分了软件完整传递偏好和模型实际采纳偏好。[真实请求和结果](tests/style-guide-e2e.cjs)

## 已有译文的英中混排论文

用 GitHub 的 0.2.107 便携版程序导入三页英文和中文记录，Reader 只读到第 1、3 页共四段。在最后一段用本机 4B 翻译、添加书签并写入笔记，再用 0.2.109 打包版打开同一个工作区。在 Original 和 Paper 原页查看第 2 页时，都能从归档创建新副本并直接读到该页。七段文字逐行对应 Mac PDFKit 的三页原文。

从恢复页翻译「重复三次测量后，峰位没有移动」，4B 返回 “After three repeated measurements, the peak position remained unchanged.”。退出重开后这个译文仍在；回到图书馆中的旧论文，第 3 页的「参考信号保持不变。」、书签、原笔记均可读。另在测试工作区暂时移开归档 PDF，按钮会报告文件缺失，归档放回后可在同一页重试。[旧版和新版的桌面对照](tests/mixed-cid-recovery-e2e.cjs) · [Mac 原生对照](https://github.com/haoyunLi/PaperBridge/actions/runs/46101516820)

## 东亚字体和黑白扫描件

0.2.107 打包版打开中、日、韩三页校准记录时，读到 0 段正文。0.2.108 在这台 RX 7800 XT 上直接读取了标题和观测记录共 9 段，逐行与 Mac PDFKit 原文相同。对 0.2.107 保存的空白论文，点击「Check saved PDF text」或再次打开原件都能恢复正文。保留了已有笔记，关闭重开后仍可切回三组语言设置阅读原译文，导出的三张页面图都含有标题及两条记录。4B 分别译出了 “A peak was observed at 532 nm.”、“The sample exhibited a peak at 633 nm.” 和 “The sample exhibited a single peak at 785 nm.”。[打包版重开与导出测试](tests/cjk-pdf-e2e.cjs)

同一台电脑从 GitHub 下载的 0.2.107 中，JPEG 2000 三色色块和 Group 4 黑白扫描的墨迹区域均显示成白色。0.2.108 打包版的三个颜色逐像素取样与无损 Flate 对照图相同，黑白扫描的墨迹与纸面取样也同 Mac PDFKit 一致。用 MinerU 4.1.7 Auto 解析黑白页时，应用识别到 RX 7800 XT 的 DirectML，提取 4 个块。TranslateGemma 4B 使用 2,881,948,220 字节显存，整篇译文保留了 532 nm 和「经过三次试验，峰值位置没有发生变化」。[扫描原页](tests/scanned-original-e2e.cjs) · [本机 OCR 与翻译](tests/live-ocr.cjs) · [Mac 参考运行](https://github.com/haoyunLi/PaperBridge/actions/runs/46100914629)

## 双 AMD 显卡与扫描译文中的反向术语

0.2.107 的设置页在本机读到 RX 7800 XT 的 16 GiB 专用显存和 Radeon 核显的 512 MiB，系统内存约 63.1 GiB。起步建议为 TranslateGemma 12B。实际解析时 MinerU Auto 选择 RX 7800 XT 上的 DirectML，Ollama 报告正在运行的 TranslateGemma 4B 占用约 2.7 GiB 显存。另以模拟的设备管理器结果验证，禁用的 48 GiB 适配器不会挤掉可用的 16 GiB 适配器。两块实体显卡在测试期间均保持启用。[硬件回归](tests/setup.test.cjs) · [Windows 显卡状态定义](https://learn.microsoft.com/en-us/windows/win32/cimwin32prov/cim-videocontroller)

在下述三页笔记上，先对扫描页译文中的「磁场」执行反查，4B 返回 “Magnetic field”。在检查器中将首选译法设为 “magnetic field (B)” 后，应用发出包含这一条词典记录的新请求，4B 返回了所指定的译法。立即重复查询复用了结果；删除该术语后再次查询，恢复了最初缓存的译法。两次复用均未向 Ollama 发起推理，已保存的整段中文译文仍与修改前逐字相同。[扫描选区与本机推理](tests/live-mixed-ocr.cjs)

## 同一份 PDF 中的文字页、扫描页与空白页

三页实验笔记的第一页含可选中文字，第二页扫描了陶瓷样品的磁场测量记录，第三页为空白。MinerU Auto 在 RX 7800 XT 上选择 DirectML。PDF 文字层仅在第一页有记录，MinerU 返回六个有文字的块，其中五个位于第二页。由原页跳到 Reader 后，TranslateGemma 4B 译出「研究人员测量了陶瓷样品对变化的磁场反应。磁场从零提升到两特斯拉，并在多次试验中进行。」

0.2.104 在空白页也显示已识别到文字。修复后只有第二页显示本页文字已就绪。重开回到空白的第三页后能进入 Reader 找到保存的译文，归档的原 PDF 与输入逐字节一致。在已保存的中文译文中选择「磁场」，用本地 4B 反查得到 “Magnetic field”。按 Esc 关闭浮窗、打开检查器，再打开并用 Esc 关闭术语表，仍能看到原选区及英文结果。[实机复测](tests/live-mixed-ocr.cjs)

## 125 页文档的最后一条观测记录

在这台 RX 7800 XT 上用 0.2.103 打包版导入一份可复现的 125 页 PDF，每页有一条编号不同的观测句。修复前 Reader 只保留了第 1 条。修复后 125 条均可阅读和翻译。在原始 PDF 使用 Ctrl+End 跳到第 125 页，关闭并重开仍显示最后一页。

从最后一段点击翻译，已安装的 TranslateGemma 4B 将 “Observation 125 in the printed notebook.” 译为「第 125 处观察记录，见于印刷的笔记本。」本次用时 6.1 秒，Ollama 报告模型显存分配为 2,881,948,220 字节。再重开阅读器和导出 Markdown，两处都保留了整段译文及编号。导出目录的原 PDF 与输入字节一致，120 张 PNG 和最后 5 页的链接均已核对。[生成文档与真实阅读操作](tests/long-facsimile-e2e.cjs)

## 4B 和推荐的 12B 在同一篇三段短文上的表现

2026-11-27，在 RX 7800 XT 上从 GitHub 0.2.101 便携包打开阅读器，用默认模型库中的 4B 和从设置下载的 12B 分别翻译以下三段，再关掉并重开应用，逐字核对六条译文。下表为这一次从点击翻译到显示结果的耗时。每个模型的第一段含加载时间。

| 需要核对的原意 | 4B 实际输出 | 12B 实际输出 |
| --- | --- | --- |
| 太阳能板为温度传感器供电，每小时记录一次 | 太阳能电池板为温度传感器供电。研究人员每小时记录一次温度。5.5 秒 | 太阳能电池板为温度传感器提供电力。研究人员每小时记录一次温度。13.6 秒 |
| 效率从 12.5% 升到 14.8%，研究未建立因果关系 | 效率从 12.5% 提高到 14.8%。 本研究未建立因果关系。0.85 秒 | 效率从 12.5% 提高到 14.8%。 该研究并未建立因果关系。4.9 秒 |
| 300 K 时平均电压为 1.25 V，差异不显著，p = 0.08 | 在 300 K 下，平均电压为 1.25 V。 这种差异在统计上不显著 (p = 0.08)。0.87 秒 | 在 300 K 时，平均电压为 1.25 V。 差异在统计学上不显著 (p = 0.08)。5.9 秒 |

12B 的 Q4_K_M 权重为 8,109,827,612 字节。Ollama 0.40.16 报告通过 ROCm 将 49/49 层放到显卡上，模型显存分配为 8,052,308,704 字节。4B 的对应分配为 2,881,948,220 字节。12B 独立临时模型目录已删除，默认服务中仍只有原有的 TranslateGemma 4B 和 Qwen3 4B。要重做临时 12B 验证，可在 `windows/` 设置 `PAPERBRIDGE_TEMPORARY_12B=1` 并运行 `node tests/live-large-model.cjs --temporary-12b`。[三段原文与验证步骤](tests/live-large-model.cjs)

## RX 7800 XT 上的 TranslateGemma 4B 和 27B

2026-11-27 在这台 16 GiB RX 7800 XT、约 63 GiB 系统内存的电脑上，用打包的 Windows 0.2.98 阅读器把同一篇两段短文从英语译成简体中文。设置中的 **Download & use** 下载并选中了 27B。Ollama 0.40.16 通过 ROCm 将 63 层中的 53 层放到显卡上。两次生成期间，它报告的模型显存用量都是 14,833,145,610 字节，4B 对应为 2,881,948,220 字节。

| 原文 | 4B 译文与耗时 | 27B 译文与耗时 |
| --- | --- | --- |
| The solar panel supplied power to the temperature sensor. The researchers recorded the temperature every hour. | 太阳能电池板为温度传感器供电。研究人员每小时记录一次温度。5.9 秒 | 太阳能电池板为温度传感器供电。研究人员每小时记录一次温度。23.9 秒 |
| The efficiency increased from 12.5% to 14.8%. The study did not establish a causal relationship. | 效率从 12.5% 提高到 14.8%。 本研究未建立因果关系。1.0 秒 | 效率从 12.5% 提高到 14.8%。该研究并未确定因果关系。8.0 秒 |

时间从点击段落翻译算到译文显示，每个模型的第一段包含加载时间。两种模型都保留了数字、百分号、否定含义和记录频率，关闭并重开应用后，两段译文均完整恢复。这是两段短文的实测。

27B 的 Q4_K_M 权重共 17,358,650,268 字节，使用独立的 Ollama 端口和模型目录。实测结束后确认临时目录已删除，默认模型库仍只有原有的两个 4B 模型。在 `windows/` 下，已安装的 4B 可用 `node tests/live-large-model.cjs --installed-4b` 复测。临时 27B 测试需在 PowerShell 设置 `$env:PAPERBRIDGE_TEMPORARY_27B='1'`，再运行 `node tests/live-large-model.cjs`。两者均可用 `PAPERBRIDGE_TEST_EXECUTABLE` 指定打包的阅读器。[实测脚本](tests/live-large-model.cjs)

重新从 GitHub 下载 0.2.101 便携版后，同机用 4B 复测了这两段，耗时分别为 7.0 秒和 0.85 秒，重开后译文完整。这个版本还用 MinerU 的 DirectML 后端从纯图像扫描件识别出 5 段，用 4B 生成中文译文和全文译稿。Ollama 报告了 2,881,948,220 字节的 4B 显存分配。[发布与下载校验](https://github.com/haoyunLi/PaperBridge/actions/runs/46076632056)

## 0.2.96 便携版首次启动

本机在 125% 缩放下运行候选便携版，262 毫秒后出现原生解压提示，约 4 秒后显示完整的首次引导。再次打开 EXE 时，原有窗口从最小化状态恢复，76 份运行文件保留完整。时间为这台电脑的一次实测。

引导与设置在同一台 RX 7800 XT 上均显示了实际的 16 GiB 显存和 C 盘剩余空间。全新 Windows 的 4B 首次使用也完成了安装、取消及续传、中文翻译和重开，译文与本机相同。[独立 Windows 的首次安装](https://github.com/haoyunLi/PaperBridge/actions/runs/45171471770)

另一台 16 GiB 的 Windows 先通过引导安装 4B，再试用 27B。27B 下载并加载后未在等待期内生成译文。释放模型内存后直接选用原来安装的 4B，无需再下载，完成了同一段的中文翻译，重开后译文仍在。[真实 27B 超时、模型切换及重开](https://github.com/haoyunLi/PaperBridge/actions/runs/45172171617)

## Windows 0.2.95 的扫描页和本地模型

用公开的 0.2.91 打开 BERT 第 6–7 页的纯图像 PDF，在 RX 7800 XT 上运行 MinerU 4.1.7 和 TranslateGemma 4B，保存书签与译文后用候选版重新打开。跨页段落的两个页码都能用键盘打开对应的原始 PDF 页，返回后译文与书签仍在。原 PDF 和 7 个解析文件逐一核对哈希一致，其中有 4 张 JPG。注释 Markdown 的书签现在保留起止页。

在同一台 AMD 电脑上，通过带路径前缀的本地 HTTPS 服务生成并重开已保存的中文译文。客户端拒绝未受信任的证书和主机名不匹配的证书。另用独立 Ollama 服务分别运行一个 GPU 层、自动 GPU 和纯 CPU 推理，三次都译为「太阳能电池板为温度传感器供电。研究人员每小时记录一次温度。」设置页显示 631.2 MiB、2.7 GiB 和纯 CPU。每次点击释放内存后，模型均从运行列表消失，已安装的权重仍在。

独立的 16 GiB 纯 CPU Windows 下载并加载了 17,358,650,268 字节的 27B 模型，约 616 秒后生成超时。设置里释放模型内存成功，随后模型盘只剩 155,648 字节，未能再下载 4B。这次验证覆盖了释放内存及空间不足的故障，没有获得 27B 译文。[27B 下载及释放内存记录](https://github.com/haoyunLi/PaperBridge/actions/runs/45166379239)

## Windows 0.2.93 的双栏阅读与摘要

从 GitHub 下载的 Windows 0.2.93 在 RX 7800 XT 上读取 ResNet 的表 14，跨栏恢复的段落在翻译后保留了 33.1%、13.3%、11.7% 和 14.4%。BERT 第 6–7 页的一句话被三张表打断，重建后原文和译文都保留了 TriviaQA 及 0.1–0.4 F1。第 3 页的 BERT 子型号及 110M、340M 参数量也保留在各自的句子里。20 页论文的摘要使用了与 Mac 相同的 11 批输入，本机完成时间为 133 秒。[Windows 发布包与 Mac 对照](https://github.com/haoyunLi/PaperBridge/actions/runs/45155801727)

在另一台全新 Windows 上，引导下载并加载了 27B。16 GiB 内存、纯 CPU 条件下，客户端约 332 秒后报告生成超时，Ollama 仍在运行。通过应用内的模型选择切换到 4B 后，同一原文生成了中文译文，退出重开后仍能读取。此次使用 GitHub 测试机下载大模型。[27B 下载、故障恢复与译文](https://github.com/haoyunLi/PaperBridge/actions/runs/45154513298)

## Windows 0.2.91 的首次本地翻译

两台全新 Windows 测试机分别从首次引导安装了签名通过校验的 Ollama 0.40.17。在收到真实模型数据后取消下载，从后台继续，分别完成了 TranslateGemma 4B（3,298,875,707 字节）和 12B（8,109,827,612 字节）的安装。两台都通过 CPU 生成译文。4B 和 RX 7800 XT 的实际结果一致，为「太阳能电池板为温度传感器供电。研究人员每小时记录一次温度。」12B 的第一句为「太阳能电池板为温度传感器提供电力。」每台都确认旧阅读器进程退出、新进程启动、原译文恢复。12B 在独立测试机下载。[4B 首装与重启](https://github.com/haoyunLi/PaperBridge/actions/runs/45140574505) · [12B 首装与重启](https://github.com/haoyunLi/PaperBridge/actions/runs/45141422747)

## RX 7800 XT 的模型显存与多栏翻译

在同一台 RX 7800 XT 上，用单独的 Ollama 服务加载本机已有的 TranslateGemma 4B，依次测试一个 GPU 层、自动分配、纯 CPU，再逐次卸载。设置页持续打开，自动读到 631.2 MiB 显存、2.7 GiB 显存、仅 CPU 和无模型四种状态。三次均使用应用的段落翻译提示，译文均为“太阳能电池板为温度传感器供电。研究人员每小时记录一次温度。” 此测试使用 2048 的上下文长度。[可复现的真机测试](tests/live-model-memory.cjs)

BERT 第六页以 `fine-` 结束，第七页的三张表格下方才接续正文。修复后，原文和实际 AMD 译文都保留了 TriviaQA 和 0.1–0.4 的 F1 差值，正文没有混入表格或页脚。ResNet 最后一页也能跨过表 14 的位置把 `re-ports` 接回正文，四个误差百分比均保留。用五篇 PDF 共 1,265 个原始段落回归，除这两处正文拼接及书目引用间距外，其余段落文字一致。[BERT 对照](https://github.com/haoyunLi/PaperBridge/actions/runs/45144662049) · [ResNet 对照](https://github.com/haoyunLi/PaperBridge/actions/runs/45142007188)

## BERT 双栏论文的正文与公式

同一份 ACL 出版的 16 页 BERT 论文经过 Windows PDF 文字层导入。第三页的跨栏插图原先截断了第二页的 `language model-ing`，图注的最后一行也出现在正文里。修复后，读者能在一个段落内选中完整句子，两栏之间的 `mini-mal` 也合为一个词。RX 7800 XT 用 TranslateGemma 4B 译出了预训练架构与最终下游架构之间的差异。第五页的隐藏向量和分类层权重在实际译文里分别保留为 `C ∈ ℝ^{H}` 和 `W ∈ ℝ^{K×H}`，关闭再打开阅读器后译文一致。四篇既有回归论文合计 811 个文字块的逐块内容与本次修复前一致。[ACL 论文](https://aclanthology.org/N19-1423/) · [Mac 原生 PDFKit 的图注、栏边界和公式选区](https://github.com/haoyunLi/PaperBridge/actions/runs/45137884416)

## 结构化论文中可运行的 Python 代码

在同一篇 *Tabbed* 论文上，两端用相同的 TranslateGemma 4B 权重处理许可证、正文、Python 导入语句和小标题。Mac 与 RX 7800 XT 的许可证译文及链接、小标题逐字一致。类型转换段落均为中文，具体措辞有所不同。Mac 和 Windows 0.2.89 都把 Python 的 `from`、`import` 译成了中文。Windows 修复后保留紧接 Python 代码块之前的合法导入语句。这行可在模型服务离线时重新生成，其余已保存译文不受影响。[Mac 真实模型对照](https://github.com/haoyunLi/PaperBridge/actions/runs/45132517461) · [论文及材料来源](tests/mac-parity/tabbed/LICENSE.md)

## 同一模型在 Mac 与 RX 7800 XT 上的逐段翻译（2026-11-22）

用 Mac 1.10.0 的原生阅读器代码和 Windows 阅读器翻译 PLOS 论文 *Good enough practices in scientific computing* 的第 54–56 段。两端均使用 Ollama 0.40.16、相同摘要指纹的 TranslateGemma 4B 及 500 字符段落上限。前两段分别请求一次，第三段分两次翻译并保存为一段。两端的全文翻译各完成一个批次。Mac 使用 Intel CPU；Windows 使用 RX 7800 XT，Ollama 报告占用 2,881,948,220 字节显存。[原生 Mac 翻译及结果文件](https://github.com/haoyunLi/PaperBridge/actions/runs/45118307078)

第 54 段要求记录数据处理步骤。Windows 0.2.85 曾把其中一句译成「数据处理是分析过程的 integral 部分」。开发版采用 Mac 的普通段落翻译提示后，在同一台 AMD 电脑上译为「数据处理对于您的分析至关重要，与统计建模和推论一样」。第 56 段两端都保留软件名 OpenRefine 和保存区域边界坐标的操作。样本为三段英文到简体中文的技术写作，覆盖段落拆分、合回及上下文连译。

2026-11-28 在 0.2.150 打包版复测，并逐字对照 Mac 实测存档的输入。第 54–56 段原文、Ollama 版本和模型摘要指纹均一致。两端均完成三段和一个全文批次。三组译文的措辞各有差别，其中第 54 段 Mac 译为「同样重要」，RX 7800 XT 译为「至关重要」。[Mac 原生测试](https://github.com/haoyunLi/PaperBridge/actions/runs/45118307078)

## 0.2.76 公开版的代码、公式与图注翻译（2026-11-22）

在 RX 7800 XT 上把同一段仪器测量说明交给 `translategemma:4b`。0.2.74 把代码中的 `sample` 译成了「样本」，还改写了 HTML 属性中的 `threshold`。0.2.76 的译文逐字保留双反引号代码、公式、带引号的 HTML 属性以及包含括号的链接和图像路径。全文译稿导出到磁盘后可重开，Reader 中的代码和链接与源文相同。Ollama 报告模型使用 2,881,948,220 字节显存。另用公开便携版对扫描 PDF 实测，Auto 选中 RX 7800 XT 的 DirectML，识别出五个文字块。[公开下载](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.76)

## 0.2.72 公开程序再次验证扫描件翻译（2026-11-21）

从 GitHub 下载 0.2.72 便携版，在 RX 7800 XT 上自动选择 ONNX DirectML。输入 PDF 没有可选文字，MinerU 识别出五段。用 `translategemma:4b` 进行单段和全文翻译，Ollama 报告模型使用 2,881,948,220 字节显存。样例正确保留了陶瓷样品、磁场与「从零提升到两特斯拉」。原文的多次试验被译成「并在多次试验中进行」，中文仍可改进。该样例用于检查识别、显卡与翻译链路。[该版本的发布文件](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.72)

## 0.2.69 自动选择和兼容模式（2026-11-21）

用公开下载的 0.2.69、MinerU 4.1.7 及 `translategemma:4b` 测试同一份扫描件。RX 7800 XT 的自动模式通过 ONNX DirectML 识别五段，兼容模式通过 CPU 也识别五段。两次均完成段落翻译和全文翻译，Ollama 报告模型使用 2,881,948,220 字节显存。解析使用 CPU 时，翻译模型仍可使用 GPU。安装入口复用环境时保留选择，切换后端后的界面状态与实际运行时一致。NVIDIA 目前有软件回归，仍缺显卡实测。

## 0.2.68 长篇 PDF 和修正后的章节翻译（2026-11-21）

RX 7800 XT 上先用 0.2.67 的公开程序将 20 页 PLOS 论文的 208 个可译段落翻成简体中文，模型为 `translategemma:4b`。随后用公开 0.2.68 重新导入原 PDF，从段落菜单单独翻译修正后的 Overview。其原文与 Mac 完全相同，中文译文覆盖原段结尾，重启后保留，Ollama 报告模型占用 2,881,948,220 字节显存。两端导出使用同一份已保存的译文，便于独立检查导出格式；此项没有评测两端分别运行模型时的翻译质量。[论文及验收记录](WHOLE_APP_REVIEW.md)

同一段的默认译文把课程名 Software Carpentry 和 Data Carpentry 合并成了“软件和数据卡普琴工作坊”。在独立测试资料库给两个专名各保存一条保留英文的术语，再用相同版本和同一台 AMD 电脑从阅读器重新翻译，译文中两个英文名称均完整保留。这是一次具体的译文质量抽查。

## 0.2.67 从公开便携版翻译章节并导出分析稿（2026-11-21）

本机检测到 AMD Radeon RX 7800 XT 和 AMD Radeon(TM) Graphics。使用从公开 Release 下载的便携版，通过 Reader 的当前章节操作翻译 *Tabbed* 的结论，Ollama 报告模型使用 2,881,948,220 字节显存。关闭并重开后仍能读取这一段中文译文。保存的 *emcee v3* 双语摘要通过导出菜单保留六条结论和五处来源。在另一份已完成的 *Tabbed* 存档上，分析导出中的 42 段原文和 42 段 AMD 译文与 Mac 使用同一输入生成的报告分别比对，渲染后文字一致。[分析导出验收](WHOLE_APP_REVIEW.md)

## 0.2.65 重开旧译稿与 Mac 导出对照（2026-11-21）

用公开版对 *Tabbed* 做了两组测试。第一组使用本机 Ollama，RX 7800 XT 完成全部 42 个可译块，10 个正文链接均保留原目标，模型报告占用 2,881,948,220 字节显存。

第二组将 0.2.64 保存的同一份译稿复制到两个独立工作区，模型地址设为离线。一个保留存档中的 Markdown，另一个将 13 个已译标题改存为纯文字，模拟仅保存纯文字译文的旧格式。旧格式在公开 0.2.64 的全文窗口只显示参考文献标题。0.2.65 在两个工作区均显示了全部 13 个译文标题和参考文献标题，切换阅读视图后退出重开，摘要书签和笔记仍在。两组导出的纯译文、全文和双语正文分别与原生 Mac 导出的内容逐块一致，图像按字节核对。这里的两端排版对照使用相同的已存译文。[原生 Mac 导出](https://github.com/haoyunLi/PaperBridge/actions/runs/44940497790/job/136956396144) · [论文](https://joss.theoj.org/papers/10.21105/joss.08964)

## 0.2.64 结构化论文译文中的链接（2026-11-21）

公开 0.2.62 在本机翻译 *Tabbed* 的结论时，曾把 Markdown 链接结尾的右括号改成全角标点。阅读器里实际可点击的地址因此包含了后续中文。这个问题与生成结果有关，同一段落的另一次翻译给出了正确地址。

0.2.64 在翻译时保留链接的 Markdown 分隔符和完整目标，标签文字仍可翻译。对于单独成行的「Review」链接，只将标签交给模型。在 RX 7800 XT 的原存档副本中，从段落菜单重新翻译后，核对了阅读器里链接的实际地址，再关闭并重开核对。旧译文可以按段手动更新。

公开便携版重开旧论文后生成了整篇中文译稿，3 个已完成块沿用原有结果，其余 39 个可译块一次完成。逐段检查了 10 个链接的实际目标。代码块 2 个、表格 1 张、图片 2 张以及文末 7 个参考文献块均保留，原 PDF 的 SHA-256 与导入时一致。通过界面导出 Markdown 文件夹后，全文文件中 16 个外部链接的目标和顺序与应用内译稿相同，两个代码块内容一致，两张图的导出文件与原图逐字节相同。本机通过 Ollama 使用 `translategemma:4b`，模型报告占用 2,881,948,220 字节显存。[期刊论文](https://joss.theoj.org/papers/10.21105/joss.08964)

## 0.2.62 当前章节与资源块（2026-11-21）

在 RX 7800 XT 上用公开便携版打开 *Tabbed* 论文的既有 MinerU 存档。选中结论正文，再分别把 Comparison 正文、代码、图片和表格滚到阅读区顶部。0.2.61 在这三种资源位置中会选到 Statement of need 或 Comparison。0.2.62 在普通正文处指向 Comparison，在三个资源位置都保留 Conclusion。从表格处执行「当前章节」后，只有结论标题和正文（第 43、44 块）增加了译文。第 35 块的旧译文、图表与原 PDF 均保留。重开后菜单显示结论已经译完。[论文](https://joss.theoj.org/papers/10.21105/joss.08964) · [公开便携版](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.62)

这次翻译由本机 Ollama 的 `translategemma:4b` 完成，模型报告使用 2,881,948,220 字节显存。另一个校准样例在原生 Mac 上使用固定模型响应，在 Windows 上分别使用固定响应和本机模型，便于独立核对选段范围。两端执行相同操作后，完成的段落数依次为 2、4、7。[原生 Mac 对照](https://github.com/haoyunLi/PaperBridge/actions/runs/44936014351/job/136942665650)

## 0.2.61 离线看扫描页与文末缩放（2026-11-21）

在 RX 7800 XT 机器上，通过 Edge 从首页下载公开便携版，将解析方式设为仅 PDF 文字层，并使用离线模型地址。扫描样例来自 ResNet 论文的前两页，经栅格化并将第 2 页旋转 1.2° 后重新保存。导入得到零个文字段落，存档 PDF 与输入逐字节一致。在 Paper 预览查看第 1 页，在 Original 查看第 2 页，放大至 125% 并滚动，退出重开后页码、缩放和页内位置均恢复。[论文原件](https://arxiv.org/abs/1512.03385)

将阅读器显示的三幅页面图像分别与 Poppler 独立渲染的两页比对。按网格统计墨迹密度，对应页的相关系数均超过 0.99，与另一页的相关系数约为 0.61。另在八页横版样例中验证了 150% 与 200% 系统显示缩放，50% 文档缩放下文末四张可见页均显示正确。翻译回归中本机 Ollama 仍使用显存，由公开版生成传感器校准段落的中文译文。[发布运行](https://github.com/haoyunLi/PaperBridge/actions/runs/44933677794)

## 0.2.60 从旧论文恢复被目录遮住的引言（2026-11-21）

在 RX 7800 XT 上用公开的 0.2.59 便携版粘贴一份九段校准样例。样例包含目录里的 References、引言、真正的文献和附录。旧版全文译稿把引言留成英文，摘要说摘录没有描述方法。用公开的 0.2.60 打开同一份旧存档，全文译稿和摘要均提示刷新。刷新后的正文包括「我们独立校准了每个传感器」，摘要提到了三个传感器的校准与测量重复性，引用条目逐字保留。附录的书签和对 *individual* 的笔记仍指向原选区。

两次运行均通过本地 Ollama 生成结果。译文使用 `translategemma:4b`，Ollama 报告该模型使用 2,881,948,220 字节显存。这个样例检验了遗漏段落的恢复。[公开下载](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.60)

## 0.2.59 从「仅 PDF 文字层」启用 OCR（2026-11-21）

在 RX 7800 XT 上对比两个公开便携版。为每版准备独立的目录，只复制已缓存的 Python、uv、软件包和模型，开始时均无 MinerU 可执行文件。通过「本地 AI 安装」进行真实安装，随后应用探测到了 MinerU 4.1.7 和 DirectML。两版都从「仅 PDF 文字层」开始，导入同一页无文字层的陶瓷实验扫描样本。

| 版本与操作 | 导入和翻译结果 |
| --- | --- |
| 0.2.58，一键安装 | 安装成功后仍为仅文字层，保留原扫描 PDF，可读文字为 0 段。 |
| 0.2.59，一键安装 | 自动启用优先 MinerU。原文件文字层为 0 段，OCR 得到 5 段。Reader 中第 3 段可以实际翻译。 |
| 0.2.59，已安装可用解析器 | 从「首次使用向导」或「本地 AI 安装」分别点击 **Use MinerU for PDFs**。两条路径各用独立资料库，均得到 5 段并完成本机翻译。 |

三个流程中，Ollama 均用 `translategemma:4b` 和显存完成翻译，重启后保留译文和解析模式。第 3 段的译文保留了「陶瓷样品」和「从零提升到两特斯拉」。OCR 原文中 `fieldwas` 两词连在一起，因此仍应对照原页。三个资料库保存的原始 PDF 均与输入逐字节相同。[公开文件启动验收](https://github.com/haoyunLi/PaperBridge/actions/runs/44928677731/job/136922341493)

## 0.2.58 用 AMD 翻译期刊表头（2026-11-21）

先用公开 0.2.57 便携版导入未修改的 *Tabbed* 四页 PDF。三组翻译使用这份已提取论文的独立副本。在 RX 7800 XT 上，从第 37 块的表中连续选中 Structural Detection、Casting、Value-based Filtering、Iterative 四个表头。每次通过 Reader 的检查器翻译，记录应用发送给本机 Ollama 的选区和返回的中文。三次均使用 `translategemma:4b`，模型占用 2,881,948,220 字节显存。[测试论文](https://joss.theoj.org/papers/10.21105/joss.08964)

| 实测版本与设置 | 输入与译文 |
| --- | --- |
| 公开 0.2.57，默认术语 | 四个列名连在一起。模型返回三行「结构检测」「基于铸造值的过滤」「迭代」，中间两个列名的含义合并。 |
| 公开 0.2.58，默认术语 | 四个列名由制表符分开。模型返回「结构检测」「铸造」「基于值的过滤」「迭代」，保留四列，但第二列不符合数据处理语境。 |
| 公开 0.2.58，在检查器保存 Casting → 类型转换 | 模型返回「结构检测」「类型转换」「基于值的过滤」「迭代」，四列由制表符分隔。 |

公开 0.2.58 还分别从 Reader 和 Paper 重开并保存了 0.2.57 的三格笔记，核对了笔记的原始 ID、正文与锚点。再次重启后，行列和引文一致。[Windows 公开下载验收](https://github.com/haoyunLi/PaperBridge/actions/runs/44926090164/job/136914804484) · [Mac 原生表格选区对照](https://github.com/haoyunLi/PaperBridge/actions/runs/44926090164/job/136912383488)

## 0.2.56 表后正文与跨单元格笔记（2026-11-21）

在 RX 7800 XT 上用 0.2.56 的公开便携版导入未修改的四页 *Tabbed* 论文。MinerU 4.1.7 在 274 字符的临时路径配置下返回 54 个块，表格和两张图可见。在 Reader 和 Paper 双语预览中，分别保存 pandas 行两个不同列上的「+」，再保存 frictionless 行横跨三个单元格的笔记。重启后六次回跳均选中原行列。[期刊原文](https://joss.theoj.org/papers/10.21105/joss.08964)

另用这篇论文的 Markdown 制作表格格式变体。本机 TranslateGemma 对新增表后句子的输出为「两位读者在比较后都成功恢复了校准。」原文、译文与双语 Markdown 均保留了表格源码。对未修改论文的第 35 块，译文保留了函数名，默认设置仍会把包名 `comma` 译成「逗号」。[公开下载与启动验收](https://github.com/haoyunLi/PaperBridge/actions/runs/44923536313/job/136907722399)

## 0.2.55 在 RX 7800 XT 上读取图表和翻译函数名（2026-11-21）

两次从 GitHub 的未签名便携版导入 *Tabbed* 原始 PDF，使用 MinerU 4.1.7 的 DirectML 和本机 Ollama 的 `translategemma:4b`。在一次测试中把临时目录设为 274 个字符。结构化 Reader 显示了比较表、514 × 401 和 530 × 418 像素的两张图。搜索 `read_csv` 命中第 35 和 38 块。翻译第 35 块后，重启仍能看到图表和保留该函数名的译文，原始 PDF 校验值相同。[测试用论文](https://joss.theoj.org/papers/10.21105/joss.08964)

| 第 35 块英译简中 | 本次输出 |
| --- | --- |
| 默认术语设置 | 译文保留函数名 `read_csv` 和 `extract`，但把 Python 包名 `comma` 译成了「逗号」。 |
| 保存英译简中的术语 `comma → comma`，在独立资料库翻译同一段 | 译文保留包名 `comma` 及两个函数名。重启后可以打开该译文。 |

Ollama 报告翻译模型使用 2,881,948,220 字节显存，约 2.7 GiB。另从公开版 0.2.54 当时退回 PDF 文字层的资料库出发，对同一篇论文重新提取为独立副本，重启后原来的 55 块与书签仍保留，新副本有 54 块。[公开文件启动测试](https://github.com/haoyunLi/PaperBridge/actions/runs/44921278562/job/136899665394)

## 0.2.52 在 RX 7800 XT 上逐段翻译（2026-11-21）

从 GitHub 下载未签名便携版，以本机 Ollama 的 `translategemma:4b` 在 Reader 中逐个翻译 *emcee v3* 的第 17、18、19 段。用两个独立资料库比较同一段英文，源 PDF 相同。第一个资料库没有保存术语，第二个保存了英译简中的 `ensemble samplers → 集成采样器`。只在第 17 段比较了这两种设置。[测试用论文](https://doi.org/10.21105/joss.01864)

| 原文内容 | 本次输出 |
| --- | --- |
| affine-invariant ensemble samplers | 未使用术语时出现「具有仿射不变性的组装采样器」。保存术语后出现「仿射不变的集成采样器」。同一段其他语句也有变化。 |
| first major release … in about 6 years | 译文保留「约 6 年」。同句中的 full re-write 译成了「一体重写」，中文表达仍需润色。 |
| HDFBackend … h5py | 两个标识符均原样保留，译文保留了把采样链序列化到磁盘的含义。 |

三段原文与译文均在重开后核对。Ollama 报告翻译模型使用 2,881,948,220 字节显存，约 2.7 GiB。另行生成双语摘要得到 6 条论点，其中 5 条有可回跳的精确引文。设置页识别出 RX 7800 XT 的 16 GiB 独立显存。[公开版下载与启动验收](https://github.com/haoyunLi/PaperBridge/actions/runs/44915960028/job/136883478941)

## 0.2.50 公开安装包和便携包（2026-11-21）

RX 7800 XT 上打开公开便携包时，安装页能同时显示显卡、已安装模型和目前为空的加载状态。完成 *emcee v3* 的双语摘要后，设置页与安装页分别显示 TranslateGemma 占用 2.7 GiB 显存、Qwen 占用 3 GiB。4 处摘要引文均跳转至正确的 Reader 段号并选中原文。另一次测试从此前用该设备保存的 2,960 字符全文译稿出发，拆段、撤销并重启后，8 个批次的来源和译文均与原稿相同。[0.2.50 公开发行](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.50)

## 0.2.49 模型内存显示（2026-11-21）

在本机 RX 7800 XT 上，从 GitHub 便携版打开一键安装，Ollama 已启动且两个模型都已安装。运行任务前 `/api/ps` 为空，界面显示暂无模型载入。检查结束后模型列表仍为空。

用公开版处理两页 *emcee v3* 论文，Qwen 生成摘要，TranslateGemma 生成中文译文。设置页和安装页分别读取到 `translategemma:4b` 占用 2.7 GiB 显存，`qwen3:4b-instruct` 占用 3 GiB 显存。此次 Ollama 报告两者的显存字节数与各自模型的总内存字节数相等。打开这两个页面没有发起生成或下载请求，重启后保存的摘要和原 PDF 均通过核对。[公开下载验收](https://github.com/haoyunLi/PaperBridge/actions/runs/44911368527/job/136869632837)

## 0.2.48 深层目录下的 MinerU 与段落来源（2026-11-21）

在本机 RX 7800 XT 上使用 MinerU 4.1.7 的 DirectML 后端解析两页期刊 PDF。设备回归把 Windows 临时目录设置到 280 个字符深处，解析工具根目录为 286 个字符。导入得到 28 个块，Reader 可读，Original 能渲染原始页。解析结束后临时工作目录已清理。另用 382 字符的中文及空格路径传入 PDF，验证了生成的 ZIP。[测试用论文](https://doi.org/10.21105/joss.01864)

另外从 GitHub 下载 0.2.48 便携版，在 0.2.47 导入失败的相同缓存路径和 278 字符临时目录重新导入。该公开包恢复使用原有模型，抽查的 ONNX 文件哈希、修改时间和缓存配置一致。MinerU 摘要的模型输入有 21 段，比 0.2.47 多四个标题。六条结论中共有四条通过原文核验的引文，重启后内容一致。改用 PDF 文字层重新导入，摘要输入从 16 段增加到 21 段，这次生成了六条结论和五条可跳转的引文。两次均使用 Qwen3 4B Instruct 和 TranslateGemma 4B。[公开包下载与离线启动](https://github.com/haoyunLi/PaperBridge/actions/runs/44909863386/job/136865012268)

要从源码复测，在 Windows 项目目录中运行以下 PowerShell 命令。若 MinerU 安装在自定义目录，可先将 `PAPERBRIDGE_LIVE_MINERU` 设为设置页显示的 `mineru.exe` 完整路径。命令仅为测试进程设置独立的临时目录与模型缓存。

```powershell
$env:PAPERBRIDGE_LIVE_PDF = (Resolve-Path 'tests/mac-parity/emcee-v3.pdf').Path
$env:PAPERBRIDGE_LIVE_DIRECTML = '1'
$env:PAPERBRIDGE_LIVE_LONG_PATHS = '1'
npm run build
npm run test:live-mineru
```

## 0.2.47 从公开便携版生成和离线阅读摘要（2026-11-21）

在 RX 7800 XT 上从公开便携版导入两页 *emcee v3*。本地 Qwen3 4B Instruct 生成六条结论，TranslateGemma 4B 翻译成中文。六条引文分别跳到 Reader 的 P20、P19、P17、P18、P17 和 P21，并选中所引的原句。关闭后重新打开，双语摘要、引文和 PDF 原文件仍可读回。再打开 0.2.46 保存的摘要，将本地模型服务设为不可用，0.2.47 仍能显示六条结论及其引文，没有请求模型。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.47) · [Windows 公开包启动验收](https://github.com/haoyunLi/PaperBridge/actions/runs/44907689194/job/136858455185)

## 0.2.45–0.2.46 真实论文的长段翻译与双语摘要（2026-11-21）

在 RX 7800 XT 上，0.2.45 的公开便携版用 TranslateGemma 4B 翻译了 *Attention Is All You Need* 原 MinerU 工作区第 71 段。500 字符上限下，895 字符的正文分为三次请求。保存后仍可在一个阅读段落内读完整译文，两个行内公式 `$O ( n )$` 与 `$O ( n / r )$` 逐字保留，重启后译文一致。[0.2.45 公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.45)

0.2.46 的公开便携版在同一个 895 字符段落复测通过。另用新导入的 *emcee v3* 打开跨页列表，按同一 500 字符上限提交两次模型请求。随后单独翻译第 2 页结尾正文，只提交一次请求。每次发送的原文均与 Mac 对应段的分块逐字一致。旧版 0.2.45 中标在第 2 页的笔记，升级后仍定位在原段偏移 229 处（按 UTF-16 代码单元计数）。

在同一篇期刊 PDF 上用 Qwen3 4B Instruct 与 TranslateGemma 4B 生成双语摘要，六条结论各附一条能在 Reader 中选中原句的引文。第一条跳到跨页列表（P20），第五条跳到第 2 页独立正文（P21）。重启后双语摘要和六条来源均与生成时一致。Ollama 报告两种模型分别占用 3,180,247,121 和 2,881,948,220 字节显存。这次核对的是引文位置、原文和保存结果。结论的学术准确性仍需读者结合原文判断。[0.2.46 公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.46) · [期刊原文](https://doi.org/10.21105/joss.01864)

## 0.2.44 学术数字、否定含义与译稿恢复（2026-11-21）

从公开便携版粘贴四段英文物理测量样例，逐段使用本地 TranslateGemma 4B 翻译。译文保留了 24 次独立曝光、15.0 °C、532.1 ± 0.3 nm、95% 置信区间 0.92 至 1.08、偏移量由 −3.2 mV 变为 +1.4 mV，以及两组 10⁻³ s 数值。第二段明确译出“并未提高信噪比”。首段中文把曝光次数放在句末，读起来略生硬。四段译文重启后逐字一致。模型已加载时，四次点击到保存分别为 510、450、439 和 576 毫秒。计时只覆盖本机这四个短段落。

设置页在本机识别 16 GiB RX 7800 XT 及核显。两页 *emcee v3* 的全文翻译和导出保留了 13 位作者署名，导出的 4,777 字节 Markdown 与保存的译稿一致。Ollama 报告模型显存用量为 2,881,948,220 字节。两种窗口大小、五档显示缩放下，长标题均有两行空间，元数据和阅读工具栏保持间距。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.44) · [期刊原文](https://doi.org/10.21105/joss.01864)

## 0.2.43 公开便携版与 RX 7800 XT（2026-11-21）

本机通过 Local AI setup 识别 RX 7800 XT。公开包用本地 TranslateGemma 4B 翻译两页 *emcee v3*，核对了 13 位作者署名、参考文献及导出的 4,796 字节 Markdown。退出重开后译稿恢复，原 PDF 的哈希相同。另测光谱学段落，已存术语“通量定标”进入请求并出现在译文中。Ollama 报告模型占用 2,881,948,220 字节显存。[0.2.43 发布记录](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.43) · [期刊原文](https://doi.org/10.21105/joss.01864)

## 0.2.42 公开便携版与 RX 7800 XT（2026-11-21）

从 GitHub 下载并校验便携版，在本机 Ollama 上用 TranslateGemma 4B 重译两页 *emcee v3*。28 个阅读块中，全文完成一批中文正文，保留了参考文献标题和六条引文。13 位作者的署名和单位编号在 Reader、全文译稿和导出中保持一致。Markdown 共 4,828 字节，逐字匹配工作区译稿。重新打开后译稿仍在，原 PDF 的 SHA-256 一致。单段光谱学测试也从印刷连字 `ﬂux calibration` 匹配到术语库的 `flux calibration`，译文中使用了指定的“通量定标”。两次测试的模型显存用量均为 2,881,948,220 字节。记录为 `test-artifacts/emcee-AMD-uaO8Bt/result.json` 和 `test-artifacts/search-amd-B8HzQ9/result.json`。[0.2.42 公开下载](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.42) · [原期刊论文](https://doi.org/10.21105/joss.01864)

## 0.2.39–0.2.40 作者署名、单位编号与本地翻译（2026-11-21）

用公开 0.2.39 的便携版重译两页 *emcee v3*，以原 PDF 署名为准。Reader 单段译文、全文译稿和导出的 Markdown 均保留了 13 位作者的原名、顺序和单位编号，包括 `Joe Zuntz8`。标题、单位名称和正文继续由 TranslateGemma 4B 翻译。导出的 4,835 字节与工作区译稿一致，关闭后重新打开，原 PDF 与译稿都可恢复。结果见 `test-artifacts/emcee-AMD-SWzlU3/result.json`。[0.2.39 公开包](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.39) · [原期刊论文](https://doi.org/10.21105/joss.01864)

公开 0.2.40 用同一台 RX 7800 XT、同一篇论文和同一模型再测。两页 PDF 解析出 28 个块，全文翻译完成一批正文，另有原文保留的参考文献标题及六条引文。13 位作者的完整署名通过了逐段、全文、导出三处核对。导出的 4,850 字节逐字匹配工作区译稿，便携版重启后译稿和原 PDF 均一致。另用光谱学句子实测设置好的术语，印刷连字 `ﬂux calibration` 在请求中匹配 `flux calibration`，模型返回“通量定标”。Ollama 报告的显存用量为 2,881,948,220 字节。记录为 `test-artifacts/emcee-AMD-894nUI/result.json` 和 `test-artifacts/search-amd-aKNL6j/result.json`。[0.2.40 公开包](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.40)

## 0.2.38 公开便携版与两页期刊论文（2026-11-21）

RX 7800 XT 上的公开便携版使用本地 Ollama 和 TranslateGemma 4B 完成两页 *emcee v3* 的全文翻译，解析出 28 个块。正文一批译为中文，七个参考文献相关块原样保留。导出文件与工作区译稿一致，共 4,795 字节。重新打开便携版后取回了同一译稿与字节一致的 PDF。Ollama 报告模型占用显存 2,881,948,220 字节。这次译稿的技术标题保留了 MCMC，但作者行把 Joe Zuntz 写成了“乔·zun茨”，部分作者单位编号也在译文中丢失。[原期刊论文](https://doi.org/10.21105/joss.01864)

另在 Reader 单段翻译中，把已保存的术语 `flux calibration` 用于含印刷连字 `ﬂux calibration` 的光谱学原文。从实际请求和译文两处确认采用“通量定标”。两次实测记录为 `test-artifacts/emcee-AMD-A0hVg0/result.json` 和 `test-artifacts/search-amd-yp5u8g/result.json`。[公开便携版与校验文件](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.38)

## 0.2.37 公开便携版的印刷连字与术语（2026-11-21）

用公开 0.2.36 与 0.2.37 便携版在同一台 RX 7800 XT 上翻译相同的英文光谱学句子。原文使用印刷连字 `ﬂux calibration`，术语库存的是普通字母 `flux calibration`，用户指定译文为“通量定标”。两个版本都通过本机中转记录请求，原样转发至同一 Ollama 服务及 TranslateGemma 4B，实测模型显存 2,881,948,220 字节。

旧版请求未附上该条术语，此次译为“流光校准”。新版请求含正确语言方向的术语，返回了“对厄切尔光谱的通量定标在每次曝光后重复进行，以检查探测器的稳定性。” 在 Reader 输入普通字母也能找到含印刷连字的原文。记录分别为 `test-artifacts/search-amd-tBvRlj/result.json` 和 `test-artifacts/search-amd-TK3VTJ/result.json`。这是一次具体句子的模型输出。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.37)

## 0.2.36 公开便携版（2026-11-21）

公开便携版检测到 AMD Radeon RX 7800 XT（专用显存 17,163,091,968 字节）。在没有 NVIDIA CUDA 驱动的这台机器上，Ollama 为 TranslateGemma 4B 分配了 2,881,948,220 字节显存。由公开包完成的两页 *emcee v3* 中文译稿含一批正文及按原文保留的七个参考文献块。使用该包内的应用导出了 4,844 字节 Markdown，逐字核对了工作区译稿。便携版重启后能读回译稿和原始 PDF。记录在 `test-artifacts/emcee-AMD-3bVqTM/result.json`。[0.2.36 公开下载](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.36)

## 0.2.35 公开便携版（2026-11-21）

在 RX 7800 XT 上从 GitHub 公开便携版导入两页 *emcee v3* PDF。新提取产生 28 个块。Ollama 加载 TranslateGemma 4B，报告 `size_vram = 2881948220` 字节。全文翻译完成一批正文，参考文献标题及六项条目均保留原文。英文标题完整译为“emcee v3：用于仿射不变的 MCMC 的 Python 组合采样工具包”。提取的英文作者行保留单位上标，模型在中文作者行中省略了部分编号。

通过该公开包内的应用执行 **Full Translation Markdown**，导出的 4,862 字节逐字匹配工作区译稿。重启便携版后译文仍在，原 PDF 的 SHA-256 与导入前一致。记录在 `test-artifacts/emcee-AMD-E3IFri/result.json`，导出样本为同目录 `paper-full.md`。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.35) · [原论文](https://doi.org/10.21105/joss.01864)

## 0.2.34 公开便携版（2026-11-21）

RX 7800 XT 用本机 Ollama 和 TranslateGemma 4B 翻译 ResNet 小节标题及脚注。标题译为“3.3. 网络架构”，脚注译文保留编号 `2` 与文献引用 `[28]`。另用双栏样张生成两批全文译稿，末条编号 `1` 与译稿在重启后保留。Ollama 报告显存占用 2,881,948,220 字节。记录在 `test-artifacts/public034-pdf-amd-E1swXP/result.json`。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.34)

## 0.2.33 公开便携版的双栏脚注与小节标题（2026-11-21）

RX 7800 XT 用从 GitHub 下载的 0.2.33 便携版再次翻译 ResNet 第 3 页。脚注译为“2 然而，这一假设仍然是一个未解决的问题。参见 [28]。”，小节译为“3.3. 网络架构”。双栏样张的全文译稿分两批完成，末条附注保留编号 `1`，重启后能重新打开译稿。本机报告 `test-artifacts/public033-pdf-amd-hFM0Yk/result.json`。[公开下载](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.33)

开发分支在 RX 7800 XT 上用本机 TranslateGemma 4B 单独翻译 ResNet 第 3 页的脚注和标题。在首次对照中，模型给出的脚注译文保留了文内引用 `[28]`，省略了开头的脚注编号 `2`。把 PDF 里识别出的上标编号留给应用排版后，相同模型的译文保留了两者，下一节标题译为“3.3. 网络架构”。对双栏校准样张生成完整中文译稿时，第二批脚注也保留了编号 `1`。Ollama 报告模型占用 2,881,948,220 字节显存。设备上的前后对照分别保存在 `test-artifacts/resnet-footnote-amd-e7k4Lb` 和 `test-artifacts/resnet-footnote-amd-JvWd1S`。

## 0.2.32 公开便携版（2026-11-21）

RX 7800 XT 上从 GitHub 下载便携版，用已保存的 15 页《Attention Is All You Need》PDF 文字层生成英中双语摘要。六批输入经过五次合并，得到六条结论。四条结论带有五处引文，逐一点击均在阅读器中选中对应原句，重启后六条结论和引文均恢复。生成、跳转及重启共用时约 63 秒。Ollama 报告 Qwen3 4B Instruct 占用 3,180,247,121 字节显存，TranslateGemma 4B 占用 2,881,948,220 字节显存。

两条结论没有通过引文核验。其中一条将英语到法语翻译的 BLEU 分数写成了 `41.-41.8`，该论文摘要中的原值是 `41.8`。界面将此条标为未验证。本机记录为 `test-artifacts/public032-summary-acceptance.log`，工作区为 `test-artifacts/public032-summary-amd-Sfc79k`。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.32)

## 0.2.31 公开便携版（2026-11-21）

从 GitHub 下载的便携版在 Radeon RX 7800 XT 上调用本机 Ollama 的 `translategemma:4b`。两篇短文分别覆盖无标题的 DOI 书目、书目之后继续的方法段。三条 DOI 引文按原样保留。方法段译出“我们使用了新鲜样本”和“团队在解冻后重复测量”。Ollama 报告模型占用 2,881,948,220 字节显存。本机报告为 `test-artifacts/public031-amd-bibliography-JobbH5/result.json`。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.31)

同一便携版对《Attention Is All You Need》的 36 段节选完成初译和改术语后的重译。两轮各有一次模型漏掉标记，界面保留原文，选择续译后完成。两份译稿的三批内容逐项保留了原有的 25、14 和 7 个标记。之前被扩写的小标题在此次译稿中保持为标题。两轮共 44 次本机模型请求，累计约 62 秒。重启后笔记及高亮保留，旧引文在新译稿中有三个匹配位置时会提示复核。本机报告为 `test-artifacts/public031-amd-regenerated-multi-weQpJ0/result.json`。

## 0.2.30 公开便携版与开发分支（2026-11-21）

RX 7800 XT 上的公开便携版通过键盘选中全文译稿中的“注”，再以鼠标选中“注意力函数”，回译为“Attention function”。应用通过本机 Ollama 返回选区解释。三次依次切换高亮颜色后仍只有一条高亮。保存笔记、将术语改为“注意力映射函数”、关闭软件并重新生成译稿，旧引文消失时，批注列表提示需要复核，笔记和高亮再次重启后仍在。此次输入为《Attention Is All You Need》的第 35、42 段，4 次模型请求均使用 `translategemma:4b`，Ollama 报告模型及显存占用均为 2,881,948,220 字节。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.30) · 本机报告 `test-artifacts/public030-amd-regenerated-notes-6OWhmi/result.json`。

较长样例取自同一论文第 35 至 76 段中的 36 段文字，分成三批。公开 0.2.30 在本地模型漏掉受保护标记时保留了该批次的原文。显式续译后，三批中原有的 25、14 和 7 处公式或标记均按原顺序保留。不过，模型还将一个 29 字符的小标题扩写到 553 字符，并添加了一段原文没有的 Softmax 公式代码，因此公开包未通过这次严格的译稿保真检查。记录位于 `test-artifacts/public030-amd-regenerated-multi-znRKAX/result.json`。随后复制这份真实译稿到隔离工作区，在同一公开便携版中标注首段术语并改词重译。新的三批译文保留全部 46 处原有标记。旧选区在其他位置仍有三处相同引文，界面提示复核，重启后笔记与高亮均保留。本机报告 `test-artifacts/public030-captured-annotation-L1rZxA/result.json` 分别记录批注结果与初译中额外的公式。

开发分支拒绝模型自行添加的公式、代码、链接和明显的标题扩写。以公开版真实返回的 553 字符回答回放时命中了校验。再在同一台机器上用相同的 36 段原文完成初译、改术语、重生成及重启。两份完整译稿逐批保留了原有的全部 46 处标记，未出现新增标记。重译后旧引文在其他位置出现三次，批注列表提示需要复核，保存的笔记内容及颜色都可恢复。两轮合计 43 次本地模型请求，耗时合计约 61 秒。该结果针对这份节选和这次模型输出。[开发分支修复](https://github.com/haoyunLi/PaperBridge/commit/0267dd4) · 本机报告 `test-artifacts/development030-amd-regenerated-multi-6kyCiq/result.json`。

## 0.2.29 公开便携版与开发分支对照（2026-11-21）

从 GitHub 下载的便携版在 RX 7800 XT 上使用 `translategemma:4b` 翻译 Transformer 编码器段落。两次请求分别生成 80 和 66 个 token，实测生成速度为 126.4 和 128.6 tokens/s。模型采用了术语表中的“逐位置全连接前馈网络”。Ollama 报告模型与显存占用均为 2,881,948,220 字节。重启后保存的原文、公式和译文通过校验。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.29) · 本机报告 `test-artifacts/portable-0229-amd-glossary-66b6sG/result.json`。

使用同一论文第 35、42 段的原文生成全文译稿，标注“注意力函数”，再改用术语“注意力映射函数”并重启、重译。模型两次都采用了指定译法。公开 0.2.29 在旧引文完全消失后仍显示普通批注。开发分支使用渲染后的文字检查旧选区，显示需要复核的提示。两次测试均在重启后保留原引文、笔记正文与珊瑚色高亮。报告分别为 `test-artifacts/baseline029-amd-regenerated-notes-yQVjLM/result.json` 和 `test-artifacts/development029-amd-regenerated-notes-9h0Win/result.json`。

## 0.2.28 公开便携版 · 2026-11-21（美国中部）

RX 7800 XT 使用 `translategemma:4b` 翻译《Attention Is All You Need》的编码器段落。该段包含公式及术语表中的 `positionwise fully connected feed-forward network`，最终保存的译文采用“逐位置全连接前馈网络”。两次模型请求分别生成 80 和 66 个 token，从发出请求到收到结果分别耗时 4.88 秒和 0.67 秒，生成阶段实测 129.2 和 129.6 tokens/s。Ollama 报告模型大小及显存占用均为 2,881,948,220 字节。关掉并重开软件后，译文、原文和引用资源通过校验。这次使用已安装的本地模型，数据限于该论文段落和这台设备。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.28) · 本机报告 `test-artifacts/portable-0228-amd-glossary-ed2grF/result.json`。

## 0.2.27 公开便携版 · 2026-11-20（美国中部）

从 GitHub 下载的 0.2.27 在 RX 7800 XT 上运行 `translategemma:4b`，实测显示公式及代码中的 `$&` 原样保存并重启恢复。在真实论文的编码器段落，应用按术语表译作“逐位置全连接前馈网络”，两次请求耗时 0.79 秒和 0.68 秒，生成速度约 129 tokens/s。Ollama 报告模型占用与显存占用均为 2,881,948,220 字节。包含公式、引用和论文资源的重启验证通过。术语表的同版本有无对照见下方 0.2.26 记录。[公开版本](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.27) · 本机报告 `test-artifacts/public-0.2.27-amd-protected-U0NUxy/result.json`、`test-artifacts/portable-0227-amd-glossary-q1hk0o/result.json`。

## 0.2.26 公开便携版 · 2026-11-20（美国中部）

同一台 RX 7800 XT 以 `translategemma:4b` 在公开 0.2.25 和 0.2.26 上翻译同一段包含显示公式及代码的英语测试文本。两次模型原始回复相同。旧版把双美元公式保存成单美元，并把代码中的 `$&` 写成占位符。新版在阅读器保存并重启后保留了 `$$E = m c^2$$` 和 `const sample = "$&"`。新版单次请求耗时 4.76 秒，约 131 tokens/s。两次本机原始报告分别为 `test-artifacts/public-0.2.25-amd-protected-r3id4p/result.json` 和 `test-artifacts/public-0.2.26-amd-protected-qSJZsU/result.json`。

在另一份已保存的真实 MinerU 论文上，新版重译 Transformer 编码器段落，两次请求耗时 1.79 秒和 0.66 秒。Ollama 报告模型占用与显存占用均为 2,881,948,220 字节。公式、引用、论文资源和重启恢复验证通过。模型将原文 *positionwise* 译为“位置相关的”，该处应按上下文理解为“逐位置的”。这次运行复用了已加载的模型，后端加载日志见下方 0.2.25 的独立记录。[公开发布](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.26) · 本机报告 `test-artifacts/portable-0226-amd-mineru-9dwTMg/result.json`。

在同一版本、同一论文和模型上，给隔离工作区添加英语 → 简体中文术语 `positionwise fully connected feed-forward network` → `逐位置全连接前馈网络`，再重译同一段。请求中包含该术语，译文逐字采用指定译法，公式和引用保留，重启再次打开仍一致。原论文库和原术语表保持原样。本机报告 `test-artifacts/portable-0226-amd-glossary-gNFxYQ/result.json`。

2026-11-20（美国中部），从 GitHub 公开下载的 [0.2.25 Portable](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.25) 在 RX 7800 XT 上用 Ollama 的 `translategemma:4b` 翻译了一段真实论文。程序识别出约 16 GiB 独显和 512 MiB 核显，Ollama 本次新增日志确认使用 ROCm。模型分配与显存分配同为 2,881,948,220 字节，两次请求耗时 4.62 秒和 0.65 秒，生成速度分别约 129.8 和 130.3 tokens/s。两处公式与源文本一致，关闭并重新打开后译文和批注保留。模型把 “position-wise” 译成了“位置相关的”，此处应理解为“逐位置的”。完整记录在 `test-artifacts/portable-0225-amd-mineru-O2Bfwz/result.json`。

2026-11-20（美国中部）在 RX 7800 XT 和同机 AMD 核显上验证显存识别。Win32_VideoController 的 32 位 AdapterRAM 为独显返回 4,293,918,720 字节。按显示适配器匹配驱动的 64 位记录后，独显得到 17,163,091,968 字节，核显得到 536,870,912 字节。真实桌面应用的 Models 和 Local AI setup 均分别显示 16 GiB、512 MiB。NVIDIA 驱动回补、同型号双卡和不可用显存有模拟回归。报告为 `test-artifacts/amd-inventory-wl4HR6/report.json`。

2026-11-20（美国中部）复测了公开 Windows 0.2.24 Portable。下载文件的 SHA-256 为 `c6881ec35ecb42e9094dbbd4293be6fb74ef432555576085de3b9550a4d5918d`。在 RX 7800 XT 上，Ollama 通过 ROCm 运行 `translategemma:4b`，报告的模型分配和显存分配均为 2,881,948,220 字节。对已有 MinerU 提取结果中的 Encoder 长段执行翻译，两次请求分别耗时 6.01 秒和 0.64 秒，生成速度约 130 tokens/s。两处公式保留，重启后译文、批注、PDF 和资源校验通过。模型把 position-wise 译成“位置相关的”，此处“逐位置的”更准确。该次复测使用既有解析结果和已安装模型。详见本机 `test-artifacts/portable-0224-amd-mineru-dsCYmx/result.json`。

2026-11-07 09:34 UTC：**公开 Windows 0.2.20 Portable 的真实长段翻译与重启通过**，报告 `test-artifacts/portable-0220-amd-mineru-Y0St0z/result.json`。公开文件 SHA-256 `e47e7fed40a9f11666e7a31660cca63aea17a0bb93a2bd40cbc1b6a0c41bf66a` 已与校验文件和 GitHub digest 核对。使用此前真实 MinerU 提取的 Attention Is All You Need（15 页、167 块），只翻译原本 pending 的第 32 段 Encoder，原 Markdown 660 字符，含两条公式。隔离设置明确预置 maxParagraphChars=500，不声称通过设置 UI 修改；已有原始工作区未改动。

公开应用的实际段落菜单发送 **两次真实 Ollama 请求**，完整 payload（模型、system、prompt、语言、标题/样式/术语、stream 和 temperature）与预期精确匹配。保护后的正文分别为 **363 / 296 字素**；结果还原两条原公式，保存 English→Simplified Chinese，无残留保护标记。两次墙钟耗时 **4.837 秒 / 0.647 秒**，分别输出 80 / 66 tokens，模型生成速度约 **129.5 / 129.4 tokens/秒**；第一次含冷加载，不能把总耗时都当作生成时间。

本次日志从调用前文件偏移读取新增行，明确记录 **AMD Radeon RX 7800 XT、ROCm gfx1101、35/35 层 GPU**，模型与显存分配均为 **2,881,948,220 字节**。适配器 WMI 的 memoryBytes 受其字段限制，不能把约 4 GiB 报告值当作此卡物理显存；本次 Ollama ROCm 设备日志给出 16,368 MiB。完整关闭重启后新译文、语言、全部其它块/输出/批注和原 PDF、MinerU 资源字节保持，renderer errors 为 0，无清理错误。中文及两条公式在 1306×758 CSS、DPR 1.25 的 CDP renderer 截图中完整可见；这是原生窗口尺寸下的渲染截图，不是 OS 桌面截屏。

译文保留层数、残差连接、引用与模型维度，但将 position-wise 译为“位置相关”，专业措辞仍需人工审校。此次只证明本机这一段的真实请求、公式/资源保全和加速路径，不是整篇质量评测，也不是旧分块算法的失败样例。本轮不重新运行 MinerU/DirectML 解析、安装环境或测试 NVIDIA。用户 Ollama 未启停或重配，按服务自身策略保持模型驻留。

2026-11-07 08:40 UTC：公开 Windows 0.2.19 Portable 完成新推理与重启验收（`test-artifacts/portable-0219-amd-4uExfj/result.json`）。仅翻译真实论文此前 pending 的第 22 段，热模型 1.094 秒、约 127.6 输出 token/秒；Ollama 0.40.15 / TranslateGemma 4B 报告 modelBytes = vramBytes = 2,881,948,220。新输出 English→Simplified Chinese 与旧第 17 段 Chinese/null 译文分别经语言切换和完整重启保留，原文、缓存与 PDF 哈希不变，renderer errors 为 0。此前冷启动生成 6.125 秒，当次新增日志确认 RX 7800 XT、ROCm gfx1101、35/35 层 GPU；首次报告因脚本把缺失空批注数组与 [] 判为不同而失败，原报告 `portable-0219-amd-YztbEf/result.json` 保留，修正空容器比较后独立重跑通过。两轮各一次生成；热运行没有新后端加载行，不冒充新的 ROCm 日志证据。译文保留 [21]/[32]、ht/ht−1 和顺序计算限制，个别措辞仍需审校；只代表本段论文和本机。环境与用户 Ollama 未修改。分块修复属于后续开发代码，不在此公开包内。

2026-11-07：公开 Windows 0.2.19 便携版通过 SHA-256、校验文件和 GitHub digest 核对后，重新打开真实 Attention Is All You Need。首次加载与完整重启均保留原有 266 个 PDF 文字段落、第 17 段已存中文译文及字节不变的 15 页原 PDF；另用独立夹具验证选中段落与阅读位置、输出语言缓存及批注删除/撤销。原生窗口与明确标注为 CDP CSS 模拟的短视口截图均已检查。此次是公开产物与保存结果的兼容验证，模型请求为 0、renderer errors 为 0，不更新下方真实推理和 GPU 加速的证据。报告为 `test-artifacts/portable-0219-TdKMsM/result.json`，具体范围与限制见[全软件复查第 79 阶段](WHOLE_APP_REVIEW.md)。

2026-11-07 05:09 UTC：公开 Windows 0.2.16 便携版通过 SHA-256 校验后，直接打开真实 Attention Is All You Need，恢复原有 AMD 中文译文，并检查新段落修复弹窗、语言状态、三种阅读模式与搜索。该次为公开产物和已保存结果的兼容验证，没有重新运行推理或更换 GPU 环境；最近一次真实模型调用仍为下述 03:21 UTC 记录。报告为 `test-artifacts/portable-0216-ggksrb/result.json`。

2026-11-07 03:21 UTC：当前开发版再次完成 `npm run test:live`。Reader 通过新 Paragraph actions 菜单翻译练习段落，选词输出“虚构的练习文档”；灯泡先打开检查器，再通过检查器按钮获得真实段落解释。摘要有 6 处已核验来源引用，全文与重启流程通过。Ollama `/api/ps` 报告 `translategemma:4b` 模型大小和显存分配均为 2,881,948,220 字节。四个样例覆盖统计数字、CD8+ T 细胞术语、中译英和 Markdown 公式/图片保留。统计例的数值与单位保留，但译文改变了 p 值短语的位置，不能把这些检查当作全面的语义准确率评测。本次没有重新安装环境、运行 MinerU 或测 NVIDIA。结果为 `test-artifacts/live-local-report.json`，界面截图为 `test-artifacts/live-amd-reader.png`。

这份记录来自本机 Windows 11 Pro（build 26200）、AMD Radeon RX 7800 XT（驱动 32.0.31035.1003，16 GiB 显存）。集成显卡是 AMD Radeon Graphics。测试使用 Ollama 0.34.2、`translategemma:4b` 和 MinerU 3.4.5。生成的工作区、报告与截图保存在被 Git 忽略的 `test-artifacts/`。

2026-11-06 用通过 SHA-256 校验的公开 Windows 0.2.2 便携版直接打开真实 MinerU 论文，在 Reader 翻译 Attention Is All You Need 的第 30 块。TranslateGemma 4B 输出了包含“堆叠的自注意力机制”的中文段落。Ollama 0.40.15 选中 RX 7800 XT 的 ROCm `gfx1101`，日志显示 35/35 层卸载到 GPU，`/api/ps` 的模型大小和显存分配均为 2,881,948,220 字节。 [公开便携版](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.2)

同日重新下载并校验公开 0.2.3 便携版。Reader 再次完成同一真实段落的中文翻译，ROCm 仍使用 RX 7800 XT，35/35 层载入 GPU，模型大小与显存分配均为 2,881,948,220 字节。 [Windows 0.2.3](https://github.com/haoyunLi/PaperBridge/releases/tag/windows-v0.2.3)

## 翻译与 AMD 加速

Ollama 的服务日志将 RX 7800 XT 识别为 `ROCm gfx1101`，并跳过集成显卡。模型加载后，`/api/ps` 报告模型占用的 2.68 GiB 全部在 VRAM。这里的 GPU 结论同时有运行时后端日志与实际显存分配作为依据。

使用 Windows 版相同的提示词与 `temperature: 0.1` 测试英文到简体中文、中文到英文、医学统计与 Markdown：

| 测试 | 本机观察 |
| --- | --- |
| 随机对照试验、95% 置信区间、`p < 0.01`、`[12]` | 保留数值、单位、显著性符号和引用标记；首次冷启动约 4.6 秒。引用标记的位置发生了变化，仍需人工审校。 |
| 单细胞 RNA 测序与 CD8+ T 细胞 | 术语保留，否定因果关系的语义保留。 |
| 中文到英文 | 英文结果通顺，保留“样本量不足以证明因果”的意思。 |
| Markdown 公式与图片 | `$\beta=0.42$` 与 `![Figure 1](figures/flow.png)` 原样还原。 |
| 热模型速度 | 约 0.22–0.44 秒/短段；约 121–130 输出 token/秒。数字只代表这台机器和这些短段。 |

真实 PaperBridge Reader 按钮完成翻译，结果写入本地论文工作区。整段解释、三种阅读显示模式、摘要、独立全文翻译及关闭重启后的恢复也经界面验证。摘要最初生成 6 条主张但 0 条精确匹配来源；现在先要求 JSON，再按模型指出的段落逐条取原文精确摘录，并且只在原段落确实包含摘录时建立链接。练习论文重测得到 6 条主张、6 条精确匹配来源；精确匹配本身不能证明主张正确。

运行方式：`npm run test:live`。此命令要求本机 Ollama 已运行且已安装 `translategemma:4b`；可用 `PAPERBRIDGE_LIVE_MODEL` 和 `PAPERBRIDGE_LIVE_OLLAMA` 指定其它本地模型与回环地址。

## 真实 PDF 与 MinerU

使用 [Attention Is All You Need](https://arxiv.org/abs/1706.03762) 的 15 页 PDF 测试了双栏、公式、图片和表格。AMD 上 MinerU 使用 CPU pipeline；应用自动导入约 83 秒，旧版粗分段生成 153 个阅读块，并保留 167 个 PDF.js 文本块。修正按行分段后，同一份 MinerU Markdown 得到 163 个阅读块，其中 25 个标题、5 张图、4 张 HTML 表和 5 个独立公式分别保留为独立结构；图注和表注成为可翻译段落。原 PDF 页面可正常打开，MinerU 辅助文件也被保存。

修正后重开这份实际 MinerU 输出，Paper 和 Reader 都显示 11 处上标、5 张图、4 张表及 5 个独立公式；`Vaswani∗` 可跨上标精确选中并显示高亮。合成论文另验证了恶意 HTML 属性被过滤、图片仍加载、选区笔记偏移正确，以及阅读字号、行距和宽度能用于 Paper 预览。运行方式：先运行 `npm run build`，再运行 `npm run test:reopen-mineru` 和 `npm run test:markdown`。重开测试复用已解析的 Markdown，不重新耗时解析 PDF。

再运行 `node tests/reopen-mineru.cjs --translate`，在真实 Reader 中分别翻译图 1 图注和表 1 表注，得到中文译文；对应的图片和 HTML 表格块没有进入翻译队列，原始资源内容不变。Ollama `/api/ps` 同时报告模型在 AMD GPU VRAM 占用 2.68 GiB。此回归使用已解析论文，仍只代表这一台 AMD 电脑和这两个图表说明。

首次自动导入失败后回退到 PDF.js。原因是 MinerU 在临时输出路径中重复 PaperBridge 的 64 位哈希文件名，使 Windows 路径过长。现使用短名临时副本和短输出路径解析，再将辅助文件复制到论文工作区；原 PDF 始终保持原样。修复后重跑同一 PDF，自动 MinerU 导入成功。

运行方式：把测试论文放在 `test-artifacts/attention-is-all-you-need.pdf`，然后运行 `npm run test:live-mineru`。也可设置 `PAPERBRIDGE_LIVE_PDF` 和 `PAPERBRIDGE_LIVE_MINERU`。

## 图像型扫描 PDF 的 OCR 与翻译

`npm run test:live-ocr` 使用私有 Python 和 Pillow 生成单页**只有图像、没有文字层**的 PDF，再通过 Windows 应用的默认 MinerU preferred 导入。应用保存的 PDF.js 文本块为 0，MinerU CPU pipeline 在本机几次运行中约 33–51 秒识别出 5 个阅读块；Reader 中的 “Researchers measured…” 段落随后经 `translategemma:4b` 译为中文。Original 原页显示“Open OCR Reader”，点击可返回识别后的段落。测试复核了本机 Ollama `/api/ps`：模型大小和显存分配均为 2,875,656,764 字节，表明这次翻译运行在 AMD GPU 上。生成 PDF、独立工作区及报告位于被 Git 忽略的 `test-artifacts/`。

此测试覆盖清晰的英文图像页。低分辨率、倾斜页面、手写体、中文扫描件和复杂多栏扫描件的 OCR 质量仍需逐项验证。可通过 `PAPERBRIDGE_LIVE_MODEL`、`PAPERBRIDGE_LIVE_OLLAMA` 和 `PAPERBRIDGE_LIVE_MINERU` 指定本地环境。

## 一键安装和其它回归

本机从无 Ollama、无 MinerU 的状态开始安装。发现并修复两处真实安装问题：Windows PowerShell 被继承的模块路径干扰，导致真实有效的 Ollama 签名被误判；uv 在解压出有效 Python 后，创建次版本快捷链接时报错。签名校验现在只加载 Windows 系统模块；MinerU 安装可以直接验证并使用私有 Python 3.12 解释器。最终一键安装返回 Ollama 模型就绪、MinerU 3.4.5 就绪、MinerU backend `pipeline`。

该阶段回归：53 个单元测试通过；Electron 工作流测试、双论文任务设置与解释缓存恢复、真实 MinerU Markdown 重开测试和 HTML 安全/选区测试通过；双页同词 PDF 的独立标注、导出及重启恢复通过；真实 Ollama 翻译/解释/摘要复测通过，模型 2.68 GiB 全部驻留 AMD VRAM；真实 MinerU 论文图表说明翻译，以及图像型扫描 PDF 的 OCR 到中文翻译复测通过。NSIS 与 portable 安装包重新构建成功，打包程序启动测试通过。Windows 验签结果确认两个安装包目前均未签名。

本次仅验证了一台 AMD 机器、一篇复杂论文和一页清晰扫描图像。NVIDIA CUDA、无独显、复杂扫描件 OCR、其它模型、长论文摘要的来源覆盖率、Mac 与 Windows 同机逐项对照、正式签名与 Windows Release 更新安装仍在 [功能映射](FEATURE_MAPPING.md)中保留为待验收项。

## 整体功能审查后的设备回归

2026-09-20（本机时区）再次执行 `npm run test:live-ocr`：真实 MinerU 提取加 Ollama 翻译共 50.8 秒。输入没有文字层，`pdfBlocks=0`、`mineruBlocks=5`，生成的中文译文为“研究人员测量了陶瓷样品对变化的磁场反应。磁场从零提升到两特斯拉，并在多次试验中进行。”本轮模型大小和 VRAM 占用仍均为 2,875,656,764 字节。

本轮同时补充模型/语言缓存切换、撤销保留后写译文、选区结果隔离、最近打开论文、模型下载取消/重试、导入取消及手动 OCR 保留文档结果的自动回归。安装包已重新构建，打包程序启动测试通过；NSIS 和 portable 的 Authenticode 状态均为 `NotSigned`。具体已修复和仍需对齐的项目见 [整体审查记录](WHOLE_APP_REVIEW.md)。

## Settings 与自动发现补齐后的设备复测

2026-09-21 再次执行 `npm run test:live-ocr`，测试没有传入 `PAPERBRIDGE_LIVE_MINERU`，保存设置中的 `mineruExecutable` 也为空，因此必须走应用统一的自动发现 resolver。应用找到私有 MinerU 3.4.5，runtime 检查为 `checked=true`、`cuda=false`，符合这台 AMD 机器使用 MinerU CPU pipeline 的设计。

这次图像型 PDF 的真实提取与翻译约 **40.7 秒**：`pdfBlocks=0`、`mineruBlocks=5`，Reader 获得中文译文；`autoDetectedMineru=true`。Ollama `/api/ps` 再次得到 `modelBytes = modelVramBytes = 2,875,656,764`，说明翻译模型在 RX 7800 XT 的 AMD GPU 显存中完整加载。自动测试同时验证 Settings 的硬件重新检测、九张推荐卡、四个任务模型和下载跨分页取消/恢复。

当前自动回归为 **83/83 单元测试**；真实 NSIS 最终包还完成了首装、应用内保存论文/高亮/笔记、同版本重装后恢复、卸载并保留论文数据。NSIS、portable 与 unpacked 主程序仍为 `NotSigned`。这些新增证据解决了“本机自动发现是否真的用于 OCR”和“真实安装器是否保留数据”，不扩大到 NVIDIA CUDA、其它 AMD 卡或复杂扫描件质量。

## macOS 1.10 对齐后的设备复测（2026-11-06 UTC）

当前 Windows 构建通过 `npm run test:live`。用真实 Reader 选中 `fictional practice document`，TranslateGemma 4B 只返回“虚构的练习文档”。同次测试覆盖段落翻译、段落解释、全文译稿及重启恢复。摘要有 6 条来源摘录逐字匹配原段落。统计段的译文保留数值和引用，但对照组与显著性符号的关系仍需人工核对。

Ollama 0.34.2 日志确认选择 `ROCm0 (AMD Radeon RX 7800 XT)`，`/api/ps` 报告模型大小与显存占用均为 2,875,656,764 字节（2.68 GiB）。热模型短段实测约 121–124 输出 token/秒，首次统计段请求耗时 4.62 秒。

本轮 `test:live-ocr` 在启动前发现本机私有工具目录缺少 MinerU，真实 OCR 仍需重新安装后复测。当前构建的 `test:import-progress-e2e` 使用受控 MinerU 响应，通过了文件名、阶段计数、取消及旧论文保护检查。

## MinerU 4.1.7 一键安装与 DirectML（2026-11-06 UTC）

从空工具目录在 Electron 的 **Local AI setup** 仅安装 MinerU。界面报告完成，用时 47.5 秒，测试复用了此前命令行试跑的模型下载缓存。自动发现识别到私有 MinerU 4.1.7，诊断报告选择 `AMD Radeon RX 7800 XT`。首次安装发现 MinerU 拒绝尚不存在的显式配置文件，改用私有目录下的默认配置路径后通过。

同版本命令行日志显示 `layout` 和 `ocr_rec` 会话使用 `DmlExecutionProvider`，并选中 RX 7800 XT；`ocr_det` 使用 CPU。Windows 界面导入合成扫描件，得到 `pdfBlocks=0`、`mineruBlocks=5`，通过 Reader 翻译并验证 Original 页可跳回 OCR Reader。导入、翻译和界面导航合计 16.0 秒。Ollama 日志报告 ROCm，`translategemma:4b` 的模型大小和显存占用均为 2,875,656,764 字节。识别文本有一处 `fieldwas` 连字，译文保留了磁场由零升到两特斯拉的含义。

同一安装在界面导入 15 页 Attention Is All You Need，38.8 秒内完成提取及原 PDF 页渲染检查。工作区保存 167 个 MinerU 阅读块，含 5 张图片、4 张表格（2 张 HTML、2 张 Markdown）和 5 个独立公式。另用相同本地 CLI 强制 ONNX CPU 解析扫描件，日志确认版面分析、检测和文字识别均使用 CPU，输出包含预期的实验段落。

复跑时将 `PAPERBRIDGE_TOOLS_ROOT` 指向一个新绝对路径，设置 `PAPERBRIDGE_LIVE_INSTALL_MINERU=1` 和 `PAPERBRIDGE_LIVE_DIRECTML=1`，启动本地 Ollama 后执行 `npm run test:live-ocr`。

## 结构化全文与便携导出（2026-11-06 UTC）

再次用空 MinerU 路径导入同一合成扫描件，自动发现 4.1.7 并提取 5 个块。用 `translategemma:4b` 先译 Reader 的实验段落，再生成全文，原有译文逐字保留在保存的全文稿中。其余 4 个块约 1.4 秒完成，含 OCR、翻译和视图导航的流程共 21.9 秒。Ollama 再次确认 RX 7800 XT 的 ROCm 路径和 2.68 GiB 显存驻留。

在独立工作区重开已解析的 15 页论文，通过 Electron 界面导出便携包。核对了 15 张可识别的 PNG（宽、高均大于 500 像素）、5 个带相对路径的图片资产、Markdown 中的表格与公式，以及导出 PDF 和工作区原 PDF 的 SHA-256 一致。

## PDF 文字层的全文分批与重启续跑（2026-11-06）

复用 Attention Is All You Need 的 15 页测试工作区副本，通过界面切换到 PDF 文字层，开始全文翻译。第 1 批译文保存后停止并关闭应用。重启后只处理剩余 6 批，第 1 批逐字保留。最终共 7 个翻译批次，均成功，停止和重启在内约 74.3 秒。Ollama 日志再次确认 ROCm，模型大小和显存占用均为 2,875,656,764 字节。此流程核验了持久化、续跑和实际显存分配，译文质量仍需人工审校。

复跑需先完成 DirectML 版的 `test:live-mineru`，再启动本机 Ollama 并运行 `npm run test:live-connected`。测试会复制工作区并在副本中覆盖逐论文模型与回环地址。

## 已有 AMD 译稿与原页的便携导出（2026-11-06）

重开上述已翻译的 15 页论文工作区副本，在 Full Translation 中翻到第 3 页并检查实际渲染。通过桌面界面导出便携包，核对全文稿引用 15 张真实 PNG、宽高均超过 500 像素，译文正文与已保存结果一致，导出的 PDF 和工作区原 PDF 字节一致。此轮复用已有 AMD 译稿。

## 长文摘要与逐批证据（2026-11-06）

复用 15 页论文的 DirectML 导入工作区副本，在界面切换为 PDF 文字层后生成双语摘要。初次用 TranslateGemma 4B 兼做摘要时，Ollama 报告响应触及上下文上限，应用保留了原工作区。Windows 现在对本地 JSON 摘要限制 2,048 个输出 token，并在截断时提示选择不同的摘要模型。

用 Qwen3 4B Instruct 生成摘要、TranslateGemma 4B 翻译结论，完成 6 个正文批次、5 次滚动合并及 6 条双语结论，耗时 584.8 秒。4 条带引文的结论引用了 3 个原段，逐字匹配，另外 2 条显示无核验来源。从仅译文模式点击引用后，Reader 恢复双语并打开对应原段。两模型均使用 RX 7800 XT 的 ROCm 后端，Ollama 报告 Qwen3 的 3,178,149,969 字节和 TranslateGemma 的 2,875,656,764 字节均在显存。抽查时，未验证来源的结论中有一条把并行化扩大到整个推理过程。

复跑需先完成 DirectML 版的 `test:live-mineru`，在本机 Ollama 下载 `qwen3:4b-instruct` 与 `translategemma:4b`，再运行 `npm run test:live-summary`。该测试复制源工作区，可用 `PAPERBRIDGE_LIVE_SUMMARY_WORKSPACE`、`PAPERBRIDGE_LIVE_SUMMARY_MODEL`、`PAPERBRIDGE_LIVE_MODEL` 和 `PAPERBRIDGE_LIVE_OLLAMA` 指定工作区、两个模型与回环地址。

## 保存术语后翻译（2026-11-06）

在隔离工作区通过 Reader 选区保存 `Self-attention → 自注意机制`，等待写盘成功后翻译该段。TranslateGemma 4B 生成“自注意机制稳定了基线注意力得分。”Ollama 日志确认使用 RX 7800 XT 的 ROCm 后端，模型大小与显存占用均为 2,881,948,220 字节。此次验证的是一个英译中样例。

## 导入策略与 DirectML 独立重提取（2026-11-06）

在隔离工作区用同一份 15 页论文验证。故意指定缺失的 MinerU 路径，严格模式保留当前练习论文和书签，优先模式打开原 PDF 并得到 214 个文字层块，原因随论文保存。切回 MinerU-only 并指定本机 MinerU 4.1.7 后，通过 **Re-extract PDF as New Copy** 创建独立副本，得到 167 个结构化块。原文字层版本仍在库中。进度日志确认 DirectML 选择 RX 7800 XT，提取及原页渲染约 28.2 秒。

## 两页双栏图像扫描（2026-11-06 UTC）

将 ResNet 论文前两页以 145 DPI 灰度栅格化，第 2 页顺时针倾斜 1.2 度，再保存成只有图像的 PDF。采用默认 MinerU preferred 和 Auto，留空可执行路径。软件自动发现先前一键安装的 MinerU 4.1.7，解析日志确认选择 `dml` 和 RX 7800 XT。日志也显示 OCR 检测会话使用 CPU。导入约 16.8 秒，PDF 文字层为 0 块，MinerU 保存 29 块，其中有 3 个图像块。五处标题与正文锚点按预期顺序出现。 [原论文](https://arxiv.org/abs/1512.03385)

从 Paper 精确 PDF 第 2 页且当前采用 PDF 文字层的状态打开 OCR Reader。后退恢复原 PDF 第 2 页，前进回到 OCR Reader。第 2 页的段落经 TranslateGemma 4B 得到中文译文，Ollama 日志确认 ROCm，模型大小与显存占用均为 2,881,948,220 字节。退出并重开后仍可查看译文和书签。实际便携导出将三个图像写为 Markdown 引用的本地文件，导出的 `original.pdf` 与扫描输入逐字节一致。该样本验证双栏和轻微倾斜的英文扫描。

## 图注翻译、术语与提取警告（2026-11-23 UTC）

在 RX 7800 XT 上从原 PDF 导入 *Attention Is All You Need* 第 7 版。第 13–15 页的三幅图共包含十行旋转轴标签。Windows 读出十行完整标签，保留图 3–5 的说明，并把图 4 的 Top 与 Bottom 说明连在同一个段落中。原生 PDFKit 的文字层还包含五处被裁出图框的内部标题。Windows 已将这五处从阅读文字中剔除，原 PDF 的 SHA-256 保持一致。[原论文](https://arxiv.org/abs/1706.03762) · [macOS 对照](https://github.com/haoyunLi/PaperBridge/actions/runs/45122595860)

在 Original PDF 中直接双击第四幅图的第二个 `application` 时，0.2.88 的透明文字层会让一处不可见标题拦截鼠标。开发版现在保留旧笔记的文字偏移，并让鼠标命中印刷文字。在两页上分别选取四处同名标签，保存八条不同笔记。退出后改变缩放，从 Reader 的标注列表逐条跳回，选区与 Mac PDFKit 的实际位置均相符。旧版的可见标签笔记仍能跳转，锚在不可见标题上的旧笔记保留并提示复核。跨过被裁文字的引文仅显示印刷内容。[Mac PDFKit 同名标签定位](https://github.com/haoyunLi/PaperBridge/actions/runs/45124348109)

这些轴标签原先触发了十条“句末缺标点”提醒。修正后，Overview 和 Reader 都保留了真正需要核对的段落。实测从 Overview 打开第 4 页警告，再点击 Compare Original，可到达原 PDF 第 4 页并返回该段。手动改写标签文字后，常规质量检查重新生效。

TranslateGemma 4B 默认曾将图 4 的 `layer 5 of 6` 译为“第 5 层（也是第 6 层）”。在阅读器选区保存 `layer 5 of 6` 和 `attention heads` 两条术语，随后使用段落菜单重新翻译，得到了“两个注意力头，也位于六层中的第五层”。退出并重新打开后，修订译文与原文均保留。此例验证了术语修订的实际效果，普通模型输出仍需结合原文判断。

## 修复期间退出与预下载取消（2026-11-06 UTC）

复制已一键安装的 MinerU 4.1.7、Python、uv 包缓存及模型到隔离目录。通过 **Repair / update MinerU** 实际离线重装。在新环境运行时验证期间正常退出，退出结束后旧环境标记恢复，暂存目录和备份目录已清理。再次启动后自动发现旧环境，仍可选择 RX 7800 XT 的 DirectML。

第二次修复通过运行时验证后，取消可选的模型预下载。Setup 显示解析器已安装，新的环境保留。随后直接用该环境重新解析两页 ResNet 图像扫描，现有模型可用，日志确认 DirectML，读取 29 个块。

## 强制终止后的修复恢复（2026-11-06 UTC）

两个隔离应用实例使用同一份 MinerU、Python 和模型副本。第一实例实际离线重装，并在图形后端验证前暂停。第二实例检测时报告正在修复，原有备份保留。强制终止第一实例后，第二实例自动恢复并探测到原来的 DirectML 环境。另一次修复通过验证后强制终止，第二实例仍能打开新版，并通过 DirectML 解析 ResNet 两页扫描，得到 29 个块。
