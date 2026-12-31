# 公司分析

| 公司 | 看板 | 更新说明 |
| --- | --- | --- |
| 中煤能源 | [经营与财务](china-coal/china-coal-dashboard.html) | [图表和数据脚本](china-coal/src/README.md)，周期图由 move_cycle_to_trend.py 单独写入 |
| 中国海油 | [产量与油田资产](cnooc-analysis/output/index.html) | [数据口径](cnooc-analysis/README.md)，在项目内执行 python3 src/build_html.py |
| 中远海控 | [经营与财务](cosco-shipping/output/cosco-dashboard.html) | [数据更新](cosco-shipping/README.md)，本地底稿依次运行 src/build_tracker.py 和 src/render_html.py |

[航运周报 Drewry](cosco-shipping/output/drewry-weekly.html) · [Alphaliner](cosco-shipping/output/alphaliner-weekly.html) · [SSE](cosco-shipping/output/sse-weekly.html) 共用中远海控项目的 src/build_weekly_pages.py。

## 更新与发布

先进入公司子项目执行对应脚本，完成后双击工作台根目录的「刷新研究目录.command」，恢复导航并同步监测期次。批量更新可从根目录运行 python3 tools/research.py --watch。新增公司按[研究目录规则](../registry/README.md)登记或自动发现。

本地请从工作台或新路径打开页面。线上由 Worker 处理旧地址，部署时将目录、静态资源排除规则和 Worker 一起更新。对内链接请直接使用新路径。
