"""Embed the workspace theme, with a local copy for isolated builds."""
from pathlib import Path

TEMPLATES = Path(__file__).parent / "templates"
SHARED = TEMPLATES.parents[4] / "common/topic-ui/topic.css"


def styles(page="dashboard"):
    base = SHARED if SHARED.is_file() else TEMPLATES / "topic.css"
    files = (base, TEMPLATES / "oil.css", TEMPLATES / f"{page}.css")
    return "\n".join(path.read_text(encoding="utf-8") for path in files)


def breadcrumb(inventory=False):
    link = ('<a href="crude_oil_dashboard.html">市场看板 ↗</a>' if inventory else
            '<a href="oil_data_inventory.html">数据目录 ↗</a>')
    return (
        '<div class="ui-bar"><div class="ui-path">'
        '<svg width="18" height="21" viewBox="0 0 24 28" aria-hidden="true">'
        '<path fill="currentColor" d="M12 1C9 6 2 13 2 17a10 10 0 0 0 20 0C22 13 15 6 12 1Z"/>'
        '<path stroke="white" fill="none" stroke-width="2" stroke-linecap="round" d="M6 17q0 5 5 6"/></svg>'
        '<a href="../../../index.html">投研工作台</a><i>/</i>专题分析<i>/</i><b>原油</b>'
        '</div><div class="ui-tools"><a href="framework.html">分析框架 ↗</a>' + link + '</div></div>'
    )
