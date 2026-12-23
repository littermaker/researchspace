# ResearchSpace

个人科研工作台 · Windows / macOS / iPhone

本项目提供离线优先的 PWA、可选的本地 Python 启动器、实验记录 SDK 和 MCP 工具。公开应用只包含通用代码和演示样例。用户数据放在本机 IndexedDB 和自行授权的独立 GitHub 私有仓库中。

## 使用方式

- Windows 和 Mac 可直接用最新版 Chrome 打开部署后的 GitHub Pages 网站，通过菜单安装。iPhone 用 Safari 打开同一网址，分享 → 添加到主屏幕。**先安装，再在主屏幕应用内配置同步。**
- 第一次打开时可浏览演示，点击「示例 · 进入我的空间」切换到真实数据。点击「新建」或导入文件也会进入真实空间。示例不上传。
- 点击「同步与设置」。在 GitHub 中准备一个以 main 为默认分支、已初始化 README 的私有仓库。进入 [GitHub 令牌设置](https://github.com/settings/personal-access-tokens/new)，创建限单个数据仓库的 fine-grained token，只授权 Contents 的 Read and write，保留默认 Metadata 读取。每台设备可独立设置到期日和令牌。将其直接粘贴到应用内，保存并同步。
- 建议默认只在当前标签页会话内使用。勾选记住令牌会以明文写入此站点本地存储。仅在自己信任和控制的设备与站点使用。GitHub Pages 同一账号的其他项目可能共享源，若该账号也部署不可信代码，请使用本地版和 CLI。切勿在公开应用仓库、聊天、截图或笔记中保存密钥。
- 可选本地版需要 Python 3.11+。Windows 双击 Start-Windows.cmd，Mac 在项目目录执行 `python3 launch.py`。访问地址固定为 `http://127.0.0.1:17423/`，启动后保留终端。配置 GitHub CLI 并完成 `gh auth login` 后可免填令牌，默认数据仓库为当前账号下的 researchspace-data，可在启动前设置 RS_REPO 和 RS_GH。断网时 CLI 自动识别账号可能失败，网络恢复后重启或显式配置 RS_REPO。
- 本机地址和线上网站使用不同的本地数据库。首次使用新入口，应先同步拉取，再录入。在网络可用时点击「一键同步」。使用系统或浏览器现有代理，应用不会自动连接 VPN。CLI 走当前终端的网络配置，浏览器代理插件不一定覆盖 CLI。

## 数据与恢复

1. 客户端按记录 ID 保存 JSON，文件路径为 `records/<id>.json`，PDF 原件为 `pdf/<SHA-256>.pdf`。仓库使用应用自己的格式，随意放入的文件不会被解析成记录。单篇 PDF 上限 32 MiB，全文提取依赖文本层，无 OCR。数据集、视频、模型权重只存路径或说明，不上传本体。
2. 同步以版本祖先判断方向，不依赖两台设备的时钟。双方新记录合并。并行编辑时网页保留远端主记录，另建本地冲突副本，请人工核对合并。SDK 同步遇到并行编辑会返回冲突 ID 并暂停该记录，双方内容保留在各自位置。此时先备份，再在客户端导入 SDK 的 JSON 副本或手工合并。
3. 同步中断可以重试。不要直接删除或手改仓库里的 JSON。应用删除会进入回收站，且 Git 历史仍可能保留旧内容。私有仓库未另做端到端加密。请先确认论文许可及数据使用范围，禁止将密钥写入训练配置。优先使用脱敏样本。
4. 点击「导出 ZIP」保存真实记录和附件，不包含凭据、主题设置与未保存草稿。恢复时通过「合并备份」导入。浏览器存储可能被清理，尤其是在私密浏览、存储空间紧张或卸载应用时，请定期同步和异地备份。

## 常用流程

| 模块 | 用法 |
| --- | --- |
| 项目、任务与日历 | 新建项目，设置进度，在任务、笔记和实验中填写同一个项目名。近七天时长来自已完成任务和笔记的手填时长，避免重复填写。活动图按记录最后更新日统计。 |
| 论文库 | 拖入 PDF 或 Zotero 导出的常见 BibTeX、RIS。支持文件夹批量导入、按标题、DOI 或文件哈希去重、关键词打标签、按 DOI 手动补全 Crossref 信息。自动字段为候选，请核对。Ctrl / ⌘ + K 搜索正文和记录。 |
| 阅读与精读 | 逐页查看原版 PDF，切换可选文本可摘录或翻译。AI 需要在设置中提供自己的模型 ID 和 API Key，授权后发送选文、当页或部分全文给所选服务。自动卡片最多用前 90000 个字符。保存批注后打开 [p.页号] 链接核实原文。标签能导航，无法证明模型引用正确。中文、双语 PDF 使用已译页面的提取文字打印，未翻译的页会标明。 |
| 论文对比 | 编辑论文补充检测器、关联策略、方法和实验数据。勾选多篇后对比并导出 CSV、XLSX、DOCX 或 LaTeX。知识图谱按项目、标签、作者和手动关联生成。 |
| 实验与绘图 | 导入 YOLO results.csv、TrackEval 空白分隔汇总、XLSX 第一张表或 JSON。一个文件作为一次实验，末行作为最终值。核对指标单位及数据集、划分、评测协议，补齐后方可排序。主指标默认优先 IDF1。Δ 为相对选定基线的有向差值，正数表示更优。按方法合并时需填写不同 Seed，计算样本标准差。查看曲线、柱状图或散点，保存原数据、SVG、PNG、打印 PDF 或下载 Python 脚本重新生成多种格式。 |
| 视频分析 | 选一个浏览器可解码的本地视频，以及 GT 和多个方法的 MOT 轨迹。文件名按字典序排列，把 GT 命名为 00-GT.txt。前六列为 frame,id,x,y,w,h，帧号从 1 开始，使用相同分辨率与帧率。点击检测框查看整条轨迹。疑似错误使用 IoU 贪心匹配，不处理官方协议的忽略区域与全部匹配规则。可变帧率和视频解码定位可能出现偏差。 |
| 写作、投稿、专利 | 手动记录进度、审稿意见和日期，正文支持 Markdown 或 LaTeX 文本、引用键、草稿与最近十次非空正文历史。引用检查仅检查本地匹配。日报与周报根据最后更新的记录生成。 |

## Python 与 MCP

在 python 目录使用 Python 3.11+。基础记录无需第三方依赖，其他功能在虚拟环境中安装 `python -m pip install -r requirements.txt`。RS_HOME 指向私有本地数据目录，默认为当前工作目录的 .researchspace。请勿指向公开仓库。RS_REPO 使用 owner/repo，RS_GH 可指定 gh 可执行文件路径。SDK 不读取浏览器数据库，双方通过同一私有仓库交换数据。

```python
import researchspace as rs

run = rs.init(
    project="Tracking",
    name="baseline-seed42",
    config={"batch": 16, "epochs": 200, "seed": 42},
    method="baseline", dataset="sample", split="val", protocol="v1",
    publish=False,
)
run.log({"epoch": 1, "loss": 0.81, "IDF1": 52.3, "HOTA": 48.2})
run.finish("示例记录，请替换为真实实验值")
```

- `publish=False` 只写磁盘。`publish=True` 需要 GitHub CLI 和 RS_REPO，在首条日志、间隔默认 300 秒和结束时尝试发布。手机点击同步查看，不是实时 WebSocket。训练中的记录请勿在其他设备编辑。建议按 epoch 记录以限制数据量。支持 `with rs.init(...) as run`，异常退出时记录失败案例。
- `python researchspace.py sync` 手动合并本地目录与云端。`python researchspace.py watch "目录"` 只将指定目录顶层 PDF 导入 SDK 本地库，每 12 秒扫描一次，不移动原文件，云端同步另行运行。
- `python analysis_tools.py inspect 图像目录` 输出 SHA-256、重复与跨划分泄漏检查、按父目录作为序列的建议划分。以序列为单位近似 7:2:1，少量序列可能有空划分。请自行核对序列目录结构。`diagnose gt.txt pred.txt` 输出疑似错误。`trajectory gt.txt pred.txt` 按相同 ID 与帧计算像素中心点 ADE 和各目标最后匹配帧的 FDE，仅用于完整对齐的预测序列。
- `python mcp_server.py` 提供本地 stdio MCP 服务，使用同一 RS_HOME。将此脚本的绝对路径配置为 MCP 客户端参数，命令使用已安装依赖的 Python 解释器。仅接入可信客户端。读取受本地库和 inbox 目录约束，写入包括笔记、任务、批注、导入与导出，操作名和时间追加到 audit.jsonl。无执行远程命令、付费训练、删除或自动发资料工具。
- `python mcp_client.py` 列出工具。`python mcp_client.py list_experiments` 调用工具。也可在工具名和 JSON 参数后显式传入自己信任的本地 stdio 服务命令及参数。`python test_local.py -v` 以临时目录运行 SDK、MCP、PDF 和数据质量测试。

## 当前范围

这是首版 PWA，非原生 Tauri、iOS 商店安装包或多人协作服务。采用 JavaScript、IndexedDB、PDF.js、ECharts 和 Python。未提供 PostgreSQL / pgvector、语义向量检索、全自动引用网络、OCR、完整公式与图片识别、Word 往返排版、实时训练调度、组会录音转写和自动做 PPT。世界模型支持指标记录和基础轨迹误差，尚无完整的预测帧与潜变量分析。部分高级图表、数据集格式互转、对比视频编码、多标签和英文界面尚未实现。AI、云端 GPU、远程执行和付费任务均未预先启用。

## 部署

web 目录为独立的静态站点，部署到 HTTPS 根目录或子目录均可。本地运行 `python serve.py --quiet`。发布静态资源变更时更新 web/sw.js 的缓存版本，使用 GitHub Pages 可将 web 目录内容放入 gh-pages 分支根目录。不要上传私有数据目录。前端依赖及许可证随 web/vendor 分发。
