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
| 导入中取消 | 显示目标文件与阶段，禁用旧论文的查找、概览、查词、高亮和撤销命令。Esc 不会清除旧选区，取消保留原论文和笔记 | [导入](tests/import-progress-e2e.cjs) · [并发](tests/task-isolation-e2e.cjs) |
| 阅读导图 | 补充中文标题及短句，兼容旧文档中带句点的标题，不重写引文和偏移 | [正文处理](tests/text.test.cjs) |
| 在两种语言中找段落 | Ctrl+F 搜索，Ctrl+G、Ctrl+Shift+G 或 Enter 切换。显示当前结果和段落数，重复段落分开计数，仅搜原文和完成的译文 | [搜索](tests/reader-search-matches-e2e.cjs) |
| 查看结果附近的段落 | 隐藏一侧命中时临时显示双语。Show in Context 回到全文，Ctrl+[ 返回对应结果，Ctrl+] 前进 | [阅读历史](tests/reading-history-e2e.cjs) |
| 从正文看图表或带编号公式 | 识别中英文唯一引用。前两个直接显示，更多引用放入菜单。重号不猜测，返回恢复来源段及选区 | [引用](tests/reader-resources-e2e.cjs) |
| 在窄窗口写笔记 | Ctrl+Shift+I 切换检查器，Ctrl+Shift+N 聚焦当前选区的笔记。窄窗采用抽屉，保留自动保存和手动重试 | [菜单](tests/edit-menu-e2e.cjs) · [笔记](tests/note-autosave-e2e.cjs) |
| 快速查词与术语 | 浮窗上下移动，切换解释语言，分别复制选区、译文和解释。换解释语言保留译文，术语变更保留解释，移除术语需确认 | [查词](tests/reader-review-e2e.cjs) · [术语](tests/terminology-e2e.cjs) |
| 并行查词 | 按选中位置截取上下文，单独取消查词不会停止整篇翻译。云端失败不会自动触发一次额外收费的查词 | [本机实测](tests/live-parallel-lookup.cjs) · [受控云端响应](tests/openai-settings-e2e.cjs) |
| 单页 PDF 划词 | 从可见文字层按选区位置提取上下文。跨页只发送选段。悬停看翻译和解释语言，选译文时翻转方向 | [PDF 上下文](tests/selection-explanation-context.test.cjs) · [浮窗](tests/reader-review-e2e.cjs) |
| 预览长文、切换文档 | 长文滚动复用定位信息，避免旧图片解码完成后抢走新位置。重开时区分重复段落和重复选词 | [1,000 段预览](tests/markdown-interaction-e2e.cjs) |

### 0.2.171 阅读与恢复复查

| 用户操作 | Windows 行为 | 检查入口 |
| --- | --- | --- |
| 搜索后从概览开始阅读 | Start Reading 返回搜索前的全文位置。返回概览再点普通 Reader 标签仍能找回当时的筛选和滚动位置 | [工具栏](tests/reader-toolbar-e2e.cjs) |
| 重新定位同一条批注 | 滚离选区后再点它，返回键会恢复刚才的位置。PDF 的上一视图与下一视图链接只能在当前 PDF 视图内使用，应用的前进与后退仍可跨标签 | [历史](tests/reading-history-e2e.cjs) · [PDF 内置链接](tests/pdf-named-actions-e2e.cjs) |
| 在重复段落中标注同一句话 | 摘要和独立全文按段落及出现顺序区分笔记。检查器删除和导出都保留另一处标注。跨段笔记导出显示阅读模式和起始一侧 | [笔记列表](tests/saved-annotations.test.cjs) · [导出](tests/analysis-annotations.test.cjs) |
| 主存档、最近副本或索引损坏 | 笔记和高亮列表损坏时尝试可读的副本。索引丢失或只能从备份恢复时，核对同一篇论文的较新快照。保留可用的本地标题与标签 | [实际重启](tests/last-opened-e2e.cjs) · [存储](tests/storage.test.cjs) |

### 旧 PDF 批注核对

若旧笔记只记下页码与引文，Windows 在同页只有一处匹配时恢复位置。若所存页码与精确选区的首个页码冲突，界面提示需要复核，禁止把它当作另一页的笔记修改。PDF 页码仍能确定时保留旧稿的页段信息。笔记导出和双语导出对无法定位的记录逐条保留，避免仅凭相同 ID 合并到其他页。

[旧 PDF 的六组 Mac 对照与冲突样例](tests/pdf-legacy-notes-e2e.cjs) · [标注编辑](tests/note-annotations.test.cjs) · [两种导出](tests/analysis-annotations.test.cjs)

### 高缩放和小窗口

窗口较矮且检查器位于底部时，新文档优先显示正文。已保存的检查器开关仍随文档恢复。Original 和 Paper 中的原始 PDF 按标题、工具栏和提示占用后的剩余空间排版。前页图像加载时保持当前页位置。见[扫描件重开与连续翻页](tests/scanned-original-e2e.cjs)和[跨页拖选与笔记](tests/e2e.cjs)。长标题最多显示两行，悬停可看全名。见[显示缩放](tests/scaled-startup-e2e.cjs)、[短窗口与笔记](tests/short-workspace-e2e.cjs)和[双屏检查](tests/multi-display-e2e.cjs)。

## 快捷键与更新

| 用户操作 | Windows 行为 | 检查入口 |
| --- | --- | --- |
| 手动检查 Windows 更新 | 帮助菜单打开设置中的 Updates，显示检查进度、结果或错误。已在其他设置页时也能切换。自动检查不打开设置 | [原生菜单](tests/menu-ui-e2e.cjs) · [更新与重启](tests/update-restart-e2e.cjs) |
| 在弹窗里用快捷键 | 资料库、术语、设置和编辑器打开时，Ctrl+Enter 不会对后面的文章发起推理。在粘贴区按 Ctrl+Enter 只能导入当前草稿，清空确认期间不提交 | [粘贴草稿](tests/paste-text-e2e.cjs) |
| 局部查询与笔记 | 在查词时添加或移除高亮保留选区。检查器标题栏可直接聚焦当前选区的笔记。长句按实际命中位置截取上下文 | [检查器](tests/reader-review-e2e.cjs) · [解释范围](tests/selection-explanation-context.test.cjs) |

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

自动检查每天至多一次，后台下载需要主动开启。静态清单命中缓存且显示已是当前版本时，0.2.170 会再读取一次发布分支上的清单。手动检查优先读取分支清单，访问受限时回退到公开来源。见[更新检查](tests/updates.test.cjs)和[安装升级](tests/public-installed-update.cjs)。

## 已保存的结果

- 在有译文的段落上选择 Translate This Paragraph 会显示已保存的译文。Generate New Translation 才重新生成。替换失败时保留原译文，普通全文重新生成中途失败或取消也保留完整旧稿。详见[逐段回归](tests/reader-actions-e2e.cjs)和[全文回归](tests/connected-translation-e2e.cjs)。
- 首次翻译没有旧稿时，普通全文按批次保存。失败和待处理的原文在预览中分开标明。标记不写入文章内容，避免改变笔记或高亮的偏移。
- OpenAI 重新生成已完成的摘要、整篇译文或单段译文前会提醒可能产生额外费用。首次翻译部分失败后，同次运行中重试相同请求会复用仍在缓存中的成功分片。[模拟请求测试](tests/openai-settings-e2e.cjs)验证请求次数和取消行为。
- 整包与单独导出使用同一份独立译稿及其语言。仅明确共享 Reader 结果的旧稿按 Reader 生成。[旧稿导出测试](tests/legacy-output-language-e2e.cjs)覆盖语言未知和混合语言。
- 只接受本机 Ollama 地址。含用户名密码、查询参数或片段的地址不会保存，用户可以在 Models 页恢复默认地址。旧设置和首次访问的论文快照、备份按文件清理相关配置，正文、译稿与笔记保留。[存储测试](tests/workspace-privacy.test.cjs)涵盖旧数据迁移。

## 验证边界

- [Mac 原生测试](https://github.com/haoyunLi/PaperBridge/actions/runs/51778334202/job/160071647431) 读取了经校验的 1.11.0 正式应用菜单和 Swift、WebKit、PDFKit 的样例结果。Windows 的搜索夹具随后补齐了已完成翻译的状态。
- [Mac 本地模型实测](https://github.com/haoyunLi/PaperBridge/actions/runs/51776077954) 与 [Windows AMD 实测](AMD_DEVICE_TEST.md) 共用六段样稿。比较数字、含义、请求次数、取消和重开行为，模型生成的中文措辞会有差异。
- [PLOS 与 JOSS 对照](https://github.com/haoyunLi/PaperBridge/actions/runs/51790658231)核对三段正文、独立全文以及许可链接、代码和标题。两个平台的 Ollama 版本不同。Windows 保留 Python 导入语句中的关键字，详见[设备记录](AMD_DEVICE_TEST.md)。
- 旧表 G10、G14、G15 分别涉及 NVIDIA 真机、更新交接和发布者签名。AMD 机器无法证实 CUDA 驱动和实际推理。GitHub 构建来源验证与 Windows Authenticode 是不同检查。未签名文件可能出现 SmartScreen 提示。
