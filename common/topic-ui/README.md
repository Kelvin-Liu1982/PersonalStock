# 专题分析 UI 规范

公共样式由 `topic.css` 提供。只在接入的专题根元素上添加 `data-topic`，先加载公共层，再加载行业样式。保留文件首行的「专题分析公共层」注释，已有离线页面以此定位样式起点。

## 阅读顺序

1. `.ui-shell` 居中，最大宽度 1320px，含左右各 22px 留白。620px 及以下留白 14px。
2. `.ui-bar` 放 `.ui-path` 工作台路径和 `.ui-tools` 同专题入口。用真实链接，保证键盘和本地文件可用。
3. `.ui-heading` 内为 `.ui-title` 和 `.ui-meta`，分别说明研究对象与数据截至期。混合频率需在指标旁另列期次、来源。
4. `.ui-strip` 放 4～6 项可比较指标，用 `--ui-cols` 指定桌面列数，默认 6。宽度不超过 1100px、620px 时依次切换为 3 列、2 列。单位和变化口径紧跟数字。
5. `.ui-tabs` 用于一级切换和二级锚点，窄屏横向滚动。吸顶偏移按导航实际高度计算。当前项同时使用颜色和下划线。
6. `.ui-chapter` 用于章节标题，`.ui-note` 用于判断与说明。先给结论，再给依据、图表与口径。保留图例、单位、缺失值和导出能力。

## 字体与颜色

| 场景 | 规范 |
| --- | --- |
| 正文 | `--ui-font` 与财报一致，14px，行高 1.7 |
| 页标题、章节、图标题 | 桌面 28、19、16px，手机前两级 23、17px |
| 数值 | `--ui-numbers` 等宽数字，核心指标 28～32px，单位 12px |
| 辅助信息 | 11～13px，使用 `--ui-muted` |
| 层级 | 白底、细线、留白，图表容器圆角 5px，无投影 |
| 行业 | 覆盖 `--ui-accent` 与 `--ui-tint`。电力为 #167668 和 #edf6f2 |
| 数据语义 | 主题色只表达导航、重点与选中态。保留原涨跌色、风险色、系列颜色和热图色阶，辅以文字或符号 |

## 公共样式维护

在工作台根目录使用 [统一工具](../../tools/topic_ui.py)。公共层只编辑 [topic.css](topic.css)，行业规则维护在下表指定的源文件中。同步工具不调用数据导出、模型计算或联网更新。

```sh
python3 tools/topic_ui.py --check
python3 tools/topic_ui.py --sync
python3 tools/topic_ui.py --check
```

不传参数默认为只读检查。退出码为零表示通过，非零时先看提示。出现「待同步」说明源样式和输出不同。缺文件、依赖或样式边界异常时，先修复再同步。所有目标预检完成后才开始逐文件替换。支持重复指定项目，例如 `python3 tools/topic_ui.py --check --only gold --only electricity`。

| --only 参数 | 维护位置及同步范围 |
| --- | --- |
| electricity | [电力维护说明](../../topics/electricity-analysis/README.md)。按页合并 src/ui 下的布局、公共 CSS 和 src/electricity.css，并同步 TOPIC_PART 静态组件 |
| gold | gold-analysis/src/gold.css。更新 gold-terminal 的 TOPIC_UI 标记块 |
| coal | coal-analysis/src/coal.css 提供主题。终端合并 layout.css、research.css，框架合并 framework.css。保留独立构建的 TOPIC_BASE 标记 |
| oil | oil-analysis/src/pipeline/templates/oil.css 与各页的 dashboard.css、inventory.css、framework.css。同步三页及独立构建备用 topic.css |
| shipping | companies/cosco-shipping/src/weekly.css 与 weekly_series.css（Drewry、Alphaliner）或 weekly_sse.css（SSE）。同步三份周报及备用 topic.css |
| rates | treasury-rates/rates.css 维护主题。按 pipeline/styles.json 合并六个发布页的样式，同步独立构建备用 pipeline/topic.css。[维护说明](../../topics/treasury-rates/更新与复核.md#页面维护) |
| carriers | carrier-comparison/carriers.html。直接引用公共 CSS，只检查引用顺序和资源是否存在 |
| cloud | carrier-cloud/web/src/index.css。按 main.tsx 的导入顺序压缩样式，更新专题首页和已存在的 web/dist/index.html。跳过 React 业务模块，不重写脚本 |

除航运外，各项目路径以 topics 为起点。运营商云需要 Node 和 web 目录现有的 esbuild-wasm 依赖。新环境可在 `topics/carrier-cloud/web` 中按锁文件执行 `npm ci` 安装。其他七个项目单独同步只需 Python 标准库。

电力、黄金的 `tools/sync_ui.py` 和国债的 `sync_ui.py` 仍支持在各自项目内运行，不传参数仍会同步该项目，传 `--check` 仅检查。普通数据更新、独立构建和离线阅读保持原有方式。

同步范围包括已登记的样式和电力页头、页脚的静态片段。发布页面变化后运行 `python3 tools/research.py` 和 `python3 tools/research.py --check` 刷新并校验研究目录。样式变化会更新页面摘要，不会替代数据期次。直接引用公共层的页面刷新浏览器即可看到新样式。

新增专题或调整模板时，在工具的 PROJECTS 和 plan 中登记路径及样式边界，并补充临时目录测试。保留 SVG 几何、地图与图表事件、图例、涨跌色、表格滚动及打印行为。
