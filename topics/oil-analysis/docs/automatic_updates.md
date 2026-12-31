# 原油看板自动更新与离线验收

## 运行方式

当前只生成项目内的 [macOS 模板](../config/local.oil.analysis.plist.example)。没有安装、注册或启动后台服务。本地通知默认关闭。看板显示的是生成时的状态，建议检查时间不代表任务已运行。

从项目根目录使用 Python 3.13、Node.js 和项目虚拟环境。需要解析原件时还要具备相应 PDF、Excel 依赖。

|命令|行为|
|---|---|
|`.venv/bin/python run.py check`|查看目标期、预计发布窗口、到期任务、变更文件和维护提醒，不联网采集|
|`.venv/bin/python run.py status`|读取最近报告及未恢复的发布错误|
|`.venv/bin/python run.py html`|使用本地数据重算并验证发布，不触发计划采集，不代表来源已更新|
|`.venv/bin/python run.py update`|执行到期来源及新增原件，补查错过的期次|
|`.venv/bin/python run.py update --weekly`|主动核对周报，保留同一批次的七组日频去重|
|`.venv/bin/python run.py update --monthly`|单独检查月度接口，失败来源仍遵守退避|
|`.venv/bin/python run.py retry`|跳过来源退避，立即补查异常任务|
|`.venv/bin/python run.py build`|手动核对周报、执行其他到期任务并重建产物。只有明确指定 `--retry-week` 才强制重采同周日频|
|`.venv/bin/python run.py tick`|运行一次计划检查，存在到期来源时会联网，闲时跳过构建|
|`.venv/bin/python run.py template`|根据当前路径生成本地 plist 示例，移动项目或更换运行环境后重新生成|

`dataset` 同样经过统一发布校验，避免留下仅数据更新的中间状态。`extract` 是独立原件预处理命令，原有解析器可能联网。常规新文件导入使用 `update`。手工编辑的 JSON 及输入原件应先保存，回退范围从命令开始时的磁盘状态算起。

## P3.1—P3.3 计划、时间和增量

- [调度参数](../config/schedule.json)默认北京时间 08:30 进行日常检查。月度、年度日期是可调整的检查窗口，按来源独立到期。初次运行时未核验的任务会补查。模板每 15 分钟检查一次到期状态，登录后可补查，电脑关机期间没有后台执行。
- [发布日历](../config/release_calendar.json)中的 wpsr 以原计划周三为键，以调整后的美东日期和时间为值。默认美东周三 10:30，以时区数据库换算。T+30、90、180 分钟以及次日 08:30、16:00 检查未齐数据。48 小时后提示核验。2027 年机构日程尚待核对，跨年预计窗口不作为已发布的证据。实际可用日沿用 P0 的 releases.json。
- [更新规则](../config/update_policy.json)登记原件入口和人工源提醒。新 EIA 观测周触发七组日度序列，原生观测合并保留。异常时仅重试对应接口，共用接口的序列一并复核。来源失败次数按目标期累计，默认上限五次。一般接口按 60、180、720、1440 分钟退避。达到上限后可用 retry，或等新目标期。
- PDF、Excel 仍需提供原件。支持的目录包括 rig_count、opec_momr、eia_steo、iea_oil、eia_aeo 及登记的中国原油进口和加工、PMI 工作簿。依据文件内容摘要检查变化。STEO 使用 steo_jan27.pdf 这类文件名，核对 Table 2 的三个年份、十二个季度值和三个年度值，表格不匹配时停止导入。OPEC WOO、机构需求预测、IMF 等沿用原有维护入口，提醒不等于已录入。

## P3.4—P3.6 一致性、留档与恢复

入口共用进程锁。第二个写入进程返回 2。命令在独立目录完成数据治理、评分、分析、历史回放、页面与目录核对，未通过时不替换正式结果。发布时逐文件原子替换、回读校验，最后替换看板。多文件切换存在短暂窗口，独立读取多个文件时建议等命令完成。写入失败会回退整批；进程被强制终止时下次运行先按 .oil-rollback 恢复。已有运行错误可用 status 核对。

未变的来源不会触发七组重新采集。仅复核或运行状态变化不会重复写入 P2。补采历史观测不补写未经发布的观点。过期检查分别使用运行日期和分析截止日期，保持原有评分和方向口径。本地服务仅提供已发布的静态文件，采集凭证只在后台采集时使用。原配置仍保留本地默认凭证，建议改用环境变量并妥善管理项目目录。

## P3.7—P3.8 查看结果

[看板](../output/crude_oil_dashboard.html)顶部展开“更新与运行状态”，[数据目录](../output/oil_data_inventory.html)的“更新监控”按数据组显示任务和观测覆盖。手工维护内容仍需核对原始报告。

- [本次运行报告](../output/oil_update.json)包含批次、实际观测、复核摘要、评分、变化、待办和建议下次检查时间。
- data/operations/state.json 保存去重依据和退避状态，runs.jsonl 记录成功运行，failures.jsonl 记录失败，未恢复的失败另见 failure.json。发布失败时静态看板保持上一成功版本。
- 如后续需要本机通知，可设置 schedule.json 的 notify。未接入外部推送。当前未启用通知，未执行任何系统任务安装。

## 离线验收

|检查|结果|
|---|---|
|同周重复、日频保留、旧响应、定向重试、周报补齐与修订|通过|
|夏令时、冬令时、延迟窗口、跨年和漏执行补查计划|通过|
|临时目录模拟跨年 STEO Table 2，中国进口与加工、PMI、钻井 Excel|通过|
|锁冲突、发布最后一步失败、目录构建失败、进程中断回退和重启|通过|
|磁盘和页面一致性、评分冲突拦截、P2 回放及重复版本保护|通过|
|桌面端状态栏、更新监控、八模块和历史交互|通过|

```sh
.venv/bin/python tools/verify_scheduler.py
.venv/bin/python tools/verify_governance.py
.venv/bin/python tools/verify_analysis.py
.venv/bin/python tools/verify_judgments.py
node tools/verify_operations.js
```

调度测试使用 2026-12-11 基线的隔离副本，模拟 12 月 18 日周报及 2027 年 1 月 STEO 数据。浏览器测试需要 Playwright 和 Chromium。没有联网核对实时接口，也没有验证 macOS 实际唤醒、通知权限或真实发布周期。
