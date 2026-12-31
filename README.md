# 业绩追踪看板

打开 [研究工作台](index.html)，按公司查阅财报或按专题进入模型。[公司档案](company.html)汇总单家公司的报告和专题关联。

## 运营商研究

| 入口 | 维护位置 |
| --- | --- |
| [运营商横向对比](topics/carrier-comparison/carriers.html) | [维护说明](topics/carrier-comparison/README.md) · annual.json 保存年度口径，src 存放页面模块，tests 存放回归测试 |
| [云与智算](topics/carrier-cloud/index.html) | [分析框架](topics/carrier-cloud/ANALYSIS_FRAMEWORK.md) · web/src 存放 React 和测算模型，scripts 导出研究数据，data 和 outputs 保存底稿 |

移动、电信、联通的旧独立看板已退役。三家财报与报告模板由公司档案和横向对比继续使用。横向对比的 working-papers 目录仅作历史溯源，不参与当前运算。云专题的 PHASE 文件由导出脚本按名称读取，保持在专题根目录。

## 目录维护

| 位置 | 用途 |
| --- | --- |
| common/workbench、common/topic-ui、common | 首页与档案资源、专题样式、跨项目导航与行情图表 |
| registry、tools | [研究目录维护](registry/README.md)、财报解析、刷新与校验。修改登记信息时编辑 [research.json](registry/research.json)，生成的 catalog.js 和 profiles.js 由工具更新 |
| reports | 财报、分析模板及本地原始材料 |
| topics | 运营商、煤炭、电力、黄金、石油、国债利率等研究项目 |
| [companies](companies/README.md) | 中煤能源、中国海油、中远海控的源码、底稿、看板和航运周报。线上旧网址由 Worker 重定向 |
| worker、wrangler.toml、.assetsignore | 在线接口、部署配置与静态资源排除范围 |
| docs、docs/history | [工作台评审](docs/投研工作台评审与改进跟踪.md)与首次迁移记录 |

## 专题样式维护

[专题公共样式规范](common/topic-ui/README.md) · [专题评审与四阶段进度](docs/专题分析公共资源评审与改进跟踪.md)

修改公共或行业样式后，在工作台根目录运行 `python3 tools/topic_ui.py --check` 查看差异。确认后执行 `python3 tools/topic_ui.py --sync`，再按下方步骤刷新目录。只改研究数据时沿用各项目原有命令。

## 更新后验证

重建子项目后双击「刷新研究目录.command」，或从根目录运行以下命令。第一条会同步索引并恢复页面导航。

~~~sh
python3 tools/research.py
python3 tools/research.py --check
python3 -B -m unittest discover -s tools
node tools/test_company_routes.mjs
for test in topics/carrier-comparison/tests/test_*.cjs; do node "$test" || break; done
(cd "topics/carrier-cloud/web" && node --experimental-strip-types test.mjs)
~~~

## 待核资料

中海油 data/earnings-materials 下的 2022Q2.pdf 与 2022Q3.pdf 内容完全相同。核实原始披露前保留两条路径，避免将两份文件当作独立季度证据。
