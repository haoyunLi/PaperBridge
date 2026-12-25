# Mac 1.11.0 与 Windows 功能对照

对照日期为 2026-12-25。基准为 [Mac 1.11.0 正式版](https://github.com/haoyunLi/PaperBridge/releases/tag/v1.11.0) 和[同版本源码](https://github.com/haoyunLi/PaperBridge/tree/4332dc7b6caeb90cba52453662a8971844610235)。下表记录 Windows 分支已实现的操作和复查入口。安装包发布状态请单独核对 [Windows 更新清单](latest-release.json) 和 GitHub Releases。标签、编译成功和本机测试通过都不能代替公开下载验证。

## 阅读与资料库

| 用户操作 | Windows 行为 | 检查入口 |
| --- | --- | --- |
| 未安装模型时试读 | 向导首页可直接试读虚构样稿，各步骤可打开 PDF。读、搜、标注不请求模型 | [启动向导](tests/onboarding-e2e.cjs) |
| 设置本机 AI | 显示检测进度，可跳转步骤、后台安装、回来取消。下载完成时保护期间新选的模型 | [设置](tests/settings-models-e2e.cjs) |
| 粘贴正文 | Ctrl+Shift+V 聚焦侧栏，Ctrl+Enter 打开，Esc 或取消保留未提交内容。清空需确认。仅成功打开且未再修改的草稿会清空 | [草稿与保存失败](tests/paste-text-e2e.cjs) |
| 查找资料 | Ctrl+Shift+L 按标题、标签和进度筛选。只有一个结果时按 Enter 打开，当前论文保留阅读和搜索位置 | [资料库](tests/library-edit-return-e2e.cjs) |
| 改本地标题与标签 | 新粘贴内容以首段起名。名称在标题栏和资料库一致，原文件名仍用于文档信息、导出和模型请求 | [本地元数据](tests/library.test.cjs) |
| 导入中取消 | 显示目标文件与阶段，禁用旧选区的查词和笔记命令。取消保留原论文和笔记 | [导入](tests/import-progress-e2e.cjs) · [并发](tests/task-isolation-e2e.cjs) |
| 阅读导图 | 补充中文标题及短句，兼容旧文档中带句点的标题，不重写引文和偏移 | [正文处理](tests/text.test.cjs) |
| 在两种语言中找段落 | Ctrl+F 搜索，Ctrl+G、Ctrl+Shift+G 或 Enter 切换。显示当前结果和段落数，重复段落分开计数，仅搜原文和完成的译文 | [搜索](tests/reader-search-matches-e2e.cjs) |
| 查看结果附近的段落 | 隐藏一侧命中时临时显示双语。Show in Context 回到全文，Ctrl+[ 返回对应结果，Ctrl+] 前进 | [阅读历史](tests/reading-history-e2e.cjs) |
| 从正文看图表或带编号公式 | 识别中英文唯一引用。前两个直接显示，更多引用放入菜单。重号不猜测，返回恢复来源段及选区 | [引用](tests/reader-resources-e2e.cjs) |
| 在窄窗口写笔记 | Ctrl+Shift+I 切换检查器，Ctrl+Shift+N 聚焦当前选区的笔记。窄窗采用抽屉，保留自动保存和手动重试 | [菜单](tests/edit-menu-e2e.cjs) · [笔记](tests/note-autosave-e2e.cjs) |
| 快速查词与术语 | 浮窗上下移动，切换解释语言，分别复制选区、译文和解释。换解释语言保留译文，术语变更保留解释，移除术语需确认 | [查词](tests/reader-review-e2e.cjs) · [术语](tests/terminology-e2e.cjs) |
| 并行查词 | 按选中位置截取上下文，单独取消查词不会停止整篇翻译。云端失败不会自动触发一次额外收费的查词 | [本机实测](tests/live-parallel-lookup.cjs) · [受控云端响应](tests/openai-settings-e2e.cjs) |
| 预览长文、切换文档 | 长文滚动复用定位信息，避免旧图片解码完成后抢走新位置。重开时区分重复段落和重复选词 | [1,000 段预览](tests/markdown-interaction-e2e.cjs) |

## 翻译与恢复

| 用户操作 | Windows 行为 | 检查入口 |
| --- | --- | --- |
| 上下文全文翻译 | 各段共享上下文，保留公式、代码、链接、图表位置。Reader 与独立全文分开保存。Build from Reader 可以明确复用逐段译文 | [结构化翻译](tests/structured-translation.test.cjs) |
| 打开旧稿、失败后续译 | 旧全文仍可读。Translate in Context 发起独立翻译，标记校验失败时保留旧稿和可重试的批次 | [旧稿重开和重试](tests/structured-draft-e2e.cjs) |
| 导出 | 有独立全文时优先保留该稿和结构。双语及原文版仍可导出，图表附件随包保存 | [Markdown](tests/markdown-parity.cjs) · [20 页 PDF](tests/pdf-journal-export-e2e.cjs) |
| 断点续译 | 105 段中已完成 30 段，剩余 75 段包含一段失败项。模拟服务精确收到 75 次请求，恢复旧模型和重启不重复请求 | [续译与磁盘错误](tests/resume-105-e2e.cjs) |
| 换语言或模型后撤销段落编辑 | 按原模型恢复译文、摘要和全文，保留后来新增的批注。旧输出无法保存时保留编辑和撤销入口 | [段落编辑](tests/paragraph-editor-e2e.cjs) |
| 保存失败、异常退出、备份损坏 | 相同内容重复保存不覆盖上一份不同的备份。另存最近论文的恢复快照 last-workspace.json，按文档 ID 和版本检查。备份锁定时报告失败 | [存储](tests/storage.test.cjs) · [资料库恢复](tests/library-recovery.test.cjs) |
| 清除本地数据 | 一并清除最近论文恢复快照。默认保留归档 PDF 副本，可勾选删除。清理中断后保护新导入的文件和原始文件 | [清理中断](tests/archive-cleanup-e2e.cjs) |

## 验证边界

- [Mac 原生测试](https://github.com/haoyunLi/PaperBridge/actions/runs/51778334202/job/160071647431) 读取了经校验的 1.11.0 正式应用菜单和 Swift、WebKit、PDFKit 的样例结果。Windows 的搜索夹具随后补齐了已完成翻译的状态。
- [Mac 本地模型实测](https://github.com/haoyunLi/PaperBridge/actions/runs/51776077954) 与 [Windows AMD 实测](AMD_DEVICE_TEST.md) 共用六段样稿。比较数字、含义、请求次数、取消和重开行为，模型生成的中文措辞会有差异。
- 旧表 G10、G14、G15 分别涉及 NVIDIA 真机、更新交接和发布者签名。AMD 机器无法证实 CUDA 驱动和实际推理。GitHub 构建来源验证与 Windows Authenticode 是不同检查。未签名文件可能出现 SmartScreen 提示。
