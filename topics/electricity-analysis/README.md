# 电力专题维护

[数据看板](output/index.html) · [研究框架](output/framework.html) · [按电源分析](output/by_source.html)

三个页面可离线阅读。保留 output 中的原始 HTML，样式同步和数据更新都以现有页面为基础。

## 样式与静态组件

| 修改范围 | 维护位置 |
| --- | --- |
| 数据看板的卡片、图表布局、地图和筛选器 | [src/ui/index.css](src/ui/index.css) |
| 框架图、移动端节点及 A4 打印 | [src/ui/framework.css](src/ui/framework.css) |
| 分电源对比矩阵和分层卡片 | [src/ui/by_source.css](src/ui/by_source.css) |
| 电力主题色、章节、标题、状态与页脚 | [src/electricity.css](src/electricity.css) |
| 跨专题版心、字体及公共组件 | [公共设计规范](../../common/topic-ui/README.md) |
| 三页工作台路径及图标 | [breadcrumb.html](src/ui/breadcrumb.html) |
| 看板和按电源页的更新信息占位、页脚 | [meta.html](src/ui/meta.html)、[footer.html](src/ui/footer.html) |

从本目录运行以下命令。第一条检查现有差异，第二条仅在需要时写入，最后两条验证同步结果。

~~~sh
python3 tools/sync_ui.py --check
python3 tools/sync_ui.py
python3 tools/sync_ui.py --check
node tools/validate_tabs.js
~~~

工作台根目录也可使用 `python3 tools/topic_ui.py --sync --only electricity`。每页的 TOPIC_UI 块按页面布局、公共样式、电力共用规则的顺序生成，保持原有优先级。TOPIC_PART 只更新指定静态片段。保留组件的 meta-line、foot-src 标识，现有脚本通过它们填入数据。

## 数据更新

继续使用原有工作簿和 `src/build_html.py` 流程。完整构建需使用项目原有的 Python 3.10 或更高版本环境，部分模块用到 `zip(strict=True)`。样式调整无需运行数据构建。

看板保留 ELEC_DATA、ELEC_GEO、ELEC_MAP 和 LINKED 四组标记。更新联动逻辑时编辑 [src/linked.js](src/linked.js)。不要手工编辑生成区块或删除现有页面。更新后可运行 tools 下的 validate_finance_forecast.py、validate_governance.py、validate_industry.py、validate_regions.py 和 validate_tabs.js 进行专项检查。

页面变化后在工作台根目录运行 `python3 tools/research.py` 和 `python3 tools/research.py --check`，同步目录并核对本地引用。
