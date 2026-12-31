"""构建产物校验：标签平衡 → 数据块可解析 → 内联脚本语法 → DOM stub 实跑。

设计要点（沿用 electricity-analysis 的教训）：
  - 正则匹配 SVG 容器用 ``\\sid=``，否则会误命中 ``data-page-node-id``；
  - 校验脚本自带 DOM stub，能在无浏览器环境下暴露「渲染函数抛错」类问题；
  - 临时文件写在 tools/.tmp/，不用 /tmp（会被系统清理）。

运行： python tools/check.py
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "output" / "index.html"
TMP = Path(__file__).resolve().parent / ".tmp"

NODE_CANDIDATES = [
    "/Users/sto1/.workbuddy/binaries/node/versions/22.22.2-6/bin/node",
    "/opt/homebrew/bin/node",
    "node",
]

BLOCK_TAGS = ["html", "head", "body", "div", "section", "table", "tbody", "thead",
              "svg", "g", "text", "script", "style", "footer", "header", "p", "span"]

# tr / td / th 不参与静态计数：它们在 template.html 的 JS 里由字符串拼接生成，
# 且同一份代码里存在 `'<tr class="…">'` 与 `"<tr>"` 两个分支字符串，
# 静态计数必然虚高。改为在 DOM stub 渲染出的实际 HTML 上核对开闭成对（见 TABLE_STRUCT）。

fails, warns = [], []


def fail(msg):
    fails.append(msg)


def warn(msg):
    warns.append(msg)


def check_tags(html):
    for tag in BLOCK_TAGS:
        o = len(re.findall(r"<" + tag + r"[\s>]", html))
        c = len(re.findall(r"</" + tag + r">", html))
        if tag in ("svg", "text", "g"):
            continue                     # SVG 内为运行时生成，静态不平衡是预期的
        if o != c:
            fail(f"标签不平衡 <{tag}>: 开 {o} / 闭 {c}")
    print(f"  标签平衡：检查 {len(BLOCK_TAGS) - 3} 类块级标签（tr/td 见渲染结构校验）")


def check_no_formula():
    """Mero 合计列必须是静态值。

    用户 2026-12-03 明确要求：Mero 合计列保持静态值、不套公式。原因是 WPS 保存时
    会清掉公式缓存，`openpyxl(data_only=True)` 读到 None，整张分设施图会静默丢数据。
    这里直接扫 xlsx，一旦又出现公式就告警。
    """
    from openpyxl import load_workbook
    try:
        wb = load_workbook(ROOT / "data" / "04_巴西反推.xlsx")
    except Exception as e:
        warn(f"无法检查公式：{e}")
        return
    hits = []
    for name in ("Mero分设施", "Búzios分设施"):
        if name not in wb.sheetnames:
            continue
        ws = wb[name]
        for row in ws.iter_rows(min_row=2):
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    hits.append(f"{name}!{c.coordinate}")
    if hits:
        warn(f"分设施表出现公式 {len(hits)} 处（应保持静态值）：{', '.join(hits[:5])}")
    else:
        print("  分设施表：无公式（静态值）")


def check_data(html):
    m = re.search(r"/\*CNOOC_DATA_START\*/(.*?)/\*CNOOC_DATA_END\*/", html, re.S)
    if not m:
        fail("未找到数据标记块")
        return None
    raw = m.group(1).strip()
    m2 = re.search(r"window\.CNOOC\s*=\s*(\{.*\});?\s*$", raw, re.S)
    if not m2:
        fail("数据块格式异常（应形如 window.CNOOC = {...};）")
        return None
    try:
        payload = json.loads(m2.group(1).replace("<\\/", "</"))
    except json.JSONDecodeError as e:
        fail(f"数据块 JSON 解析失败：{e}")
        return None
    for key in ("metrics", "annual", "periods", "fields", "exploration",
                "overseasDev", "overseasExp", "ledger", "bridge", "projects",
                "todo", "brazilSource", "guyana", "entitle"):
        if key not in payload:
            fail(f"数据块缺少字段 {key}")
    print(f"  数据块：解析成功，键 {len(payload)} 个，台账 {len(payload.get('fields', []))} 条")
    return payload


def check_svg_shell(html):
    ids = re.findall(r"<svg[^>]*\sid=\"([^\"]+)\"", html)
    if not ids:
        fail("未找到带 id 的 SVG 容器")
    for i in ids:
        seg = re.search(r"<svg[^>]*\sid=\"" + re.escape(i) + r"\"[^>]*>(.*?)</svg>", html, re.S)
        if seg and seg.group(1).strip():
            warn(f"SVG 容器 #{i} 非空（应为空壳，由 JS 渲染）")
    print(f"  SVG 容器：{len(ids)} 个 → {', '.join(ids)}")


def node_bin():
    for c in NODE_CANDIDATES:
        if shutil.which(c) or Path(c).exists():
            return c
    return None


def run_node(node, js_path, check_only=False):
    cmd = [node, "--check", str(js_path)] if check_only else [node, str(js_path)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    return r.returncode, r.stdout, r.stderr


def brief(err):
    """从 node stderr 里取一行有效信息（末行常是版本号，无意义）。"""
    lines = [ln.strip() for ln in err.strip().splitlines() if ln.strip()]
    for ln in lines:
        if ln.startswith("Node.js v") or ln.startswith("^") or ln.startswith("at "):
            continue
        return ln
    return lines[0] if lines else "unknown"


def check_scripts(html):
    node = node_bin()
    if not node:
        warn("未找到 node，跳过脚本语法与实跑校验")
        return
    blocks = re.findall(r"<script>(.*?)</script>", html, re.S)
    if not blocks:
        fail("未找到内联脚本")
        return
    TMP.mkdir(parents=True, exist_ok=True)

    for i, b in enumerate(blocks):
        p = TMP / f"block{i}.js"
        p.write_text(b, encoding="utf-8")
        rc, out, err = run_node(node, p, check_only=True)
        if rc != 0:
            fail(f"脚本块 {i} 语法错误：{brief(err)}")
    print(f"  脚本语法：{len(blocks)} 个块通过 node --check")

    harness = TMP / "_harness.js"
    harness.write_text(HARNESS, encoding="utf-8")
    combined = TMP / "combined.js"
    combined.write_text("\n;\n".join(blocks), encoding="utf-8")
    rc, out, err = run_node(node, harness)
    if rc != 0:
        fail(f"DOM stub 实跑失败：{brief(err or out)}")
        return
    report = json.loads(out)
    for k, v in report.items():
        if v["status"] == "missing":
            fail(f"#{k} 未被任何渲染函数写入")
        elif v["status"] == "empty":
            fail(f"#{k} 渲染为空")
        elif v["status"] == "bad":
            fail(f"#{k} 含异常字面量（NaN/undefined/null）")
        elif v["len"] < 40 and not v.get("skipLen"):
            warn(f"#{k} 渲染内容偏短（{v['len']} 字符）")
        # 表格类节点：在渲染结果上核对 tr/td 开闭成对，比数源码里的字符串可靠。
        if k.startswith("tbl_") and v["status"] == "ok":
            if v["tr"] != v["trc"]:
                fail(f"#{k} 表格行不闭合 <tr> {v['tr']} / </tr> {v['trc']}")
            if v["td"] != v["tdc"]:
                fail(f"#{k} 单元格不闭合 <td> {v['td']} / </td> {v['tdc']}")
            if v["rows"] and v["td"] % v["rows"]:
                fail(f"#{k} 各行列数不齐：{v['td']} 个 td / {v['rows']} 行")
    print(f"  DOM stub：{len(report)} 个节点渲染成功，异常 0")
    for k, v in report.items():
        print(f"    #{k:<18} {v['len']:>6} 字符")


HARNESS = r"""
const fs = require("fs");
const path = require("path");
const code = fs.readFileSync(path.join(__dirname, "combined.js"), "utf8");
const store = Object.create(null);

function mk(id) {
  return {
    id: id, _h: "", _t: "", style: {}, className: "",
    set innerHTML(v) { this._h = String(v); store[id] = this._h; },
    get innerHTML() { return this._h; },
    set textContent(v) { this._t = String(v); store[id] = this._t; },
    get textContent() { return this._t; },
    appendChild() {}, setAttribute() {}, removeAttribute() {},
    addEventListener() {}, classList: { add() {}, remove() {} }
  };
}

global.document = {
  getElementById(id) { return (this._els = this._els || {})[id] || (this._els[id] = mk(id)); },
  createElement() { return mk("_tmp"); },
  querySelector() { return mk("_q"); },
  querySelectorAll() { return []; }
};
global.window = global;

try { eval(code); } catch (e) { console.error("EVAL ERROR:", e.stack || e); process.exit(1); }

const ids = ["kpis", "ch_annual", "ch_yoy", "ch_ledger", "ledger_stats", "lg_watch",
             "n_fields", "n_osdev", "tbl_fields", "tbl_gasfields", "tbl_os_dev",
             "fleet_grid", "fleet_stat", "bzfleet_grid", "bzfleet_stat", "merofleet_grid", "merofleet_stat",
             "ch_merofac", "ch_buzfac", "lg_merofac", "lg_buzfac", "tbl_merofac", "tbl_buzfac",
             "tbl_legend", "osb_stats", "ch_os_bridge", "tbl_os_bridge",
             "gy_stats", "ch_guyana", "tbl_guyana",
             "tbl_bridge", "tbl_assume",
             "eb_stats", "ch_entitle", "ch_entitle_step",
             "tbl_entitle", "tbl_entitle_scen", "tbl_entitle_month", "tbl_entitle_buz",
             "tbl_projects", "tbl_projects_next", "tbl_todo"];
const out = {};
// 计数类节点（「（64 项）」这种几十字符的短文本）不适用「内容偏短」告警。
const SKIP_LEN = { n_fields: 1, n_osdev: 1, fleet_stat: 1, bzfleet_stat: 1, merofleet_stat: 1 };
for (const id of ids) {
  const html = store[id];
  if (html === undefined) { out[id] = { status: "missing", len: 0 }; continue; }
  const len = html.length;
  let status = "ok";
  if (!len) status = "empty";
  else if (/NaN|undefined|\bnull\b/.test(html)) status = "bad";
  const cnt = (re) => (html.match(re) || []).length;
  out[id] = { status: status, len: len, skipLen: !!SKIP_LEN[id],
              tr: cnt(/<tr[\s>]/g), trc: cnt(/<\/tr>/g),
              td: cnt(/<td[\s>]/g), tdc: cnt(/<\/td>/g),
              rows: cnt(/<tr[\s>]/g) - 1 };
}
process.stdout.write(JSON.stringify(out));
"""


def main():
    if not HTML.exists():
        raise SystemExit(f"产物不存在：{HTML}（先运行 src/build_html.py）")
    html = HTML.read_text(encoding="utf-8")
    print(f"校验 {HTML.relative_to(ROOT)}（{len(html):,} 字符）")
    check_tags(html)
    check_no_formula()
    check_data(html)
    check_svg_shell(html)
    check_scripts(html)

    print()
    for w in warns:
        print(f"  ⚠ {w}")
    if fails:
        print(f"  ✗ 失败 {len(fails)} 项：")
        for f in fails:
            print(f"    - {f}")
        sys.exit(1)
    print("  ✓ 全部通过")


if __name__ == "__main__":
    main()
