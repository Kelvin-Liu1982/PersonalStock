# 国际黄金专题维护

[国际黄金研究](output/gold-terminal.html) 同时是页面模板和可直接打开的成品。保留该文件、数据标记及已有节点标识。数据脚本只更新其中的指定区域，无法从 Excel 还原整个页面。

## 样式和交互

公共版心和字体来自 [topic.css](../../common/topic-ui/topic.css)。黄金配色、布局、图表、移动端适配统一维护在 [gold.css](src/gold.css)。在本目录执行以下命令同步并检查。不要手改 HTML 的 TOPIC_UI 区域，历史浅色迁移脚本不参与日常构建。

```sh
python3 tools/sync_ui.py
python3 tools/sync_ui.py --check
```

四个展开面板共用页面内的 `bindPanel`。卡片和面板使用相同前缀加 `Toggle` 和 `Panel`。供需卡保留动态季度标题。现货刷新只在 HTTP 环境启用，本地文件模式可查看内嵌数据。

## 数据和验证

[数据更新记录](数据fetch方案.md) 记录原有采集流程。沿用 `data/gold_data.xlsx` 数据仓。以下第一条命令只校验，第二条把数据注入页面，第三条在本地运行专题检查。

```sh
python3 src/build_html.py --check
python3 src/build_html.py
for test in tools/*.js; do node "$test" || break; done
```

发布页面变更后，在仓库根目录执行 `python3 tools/research.py` 和 `python3 tools/research.py --check` 更新并检查研究目录。
