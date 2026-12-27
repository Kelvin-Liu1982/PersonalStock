"""把省级 GeoJSON 转成静态 SVG 路径 + 投影参数（供前端数据驱动叠加点位）。

数据源：data/geo/china_provinces.geojson
  —— 国内权威省级边界（含台湾省、香港、澳门），并含「南海诸岛·十段线」要素（无 name）。

产出：data/china_geo.json
  proj    主图投影参数（Web Mercator），前端用同一公式把经纬度换算成 SVG 坐标，
          保证底图与点位严格对齐（不依赖任何在线地图服务）。
  provinces  省级面路径（简化后）
  inset      南海诸岛小图（标准制图惯例：主图右下角插图）

用法：
    <venv>/bin/python src/build_china_svg.py
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paths import DATA  # noqa: E402

SRC = DATA / "geo" / "china_provinces.geojson"
OUT = DATA / "china_geo.json"

EPS = 0.045          # Douglas-Peucker 简化阈值（度）
MIN_RING_PTS = 4     # 简化后少于该点数的环丢弃（去碎岛）
MIN_AREA = 0.0005    # 环最小面积（平方度），过滤碎岛（港澳需保留）
W = 1000             # 主图宽度（SVG 用户单位）
MAIN_MIN_LAT = 17.0  # 主图纬度下限：三沙群岛交给南海小图（标准制图惯例）

# 省级名称标注锚点：(简称, 纬度, 经度, dx, dy)
# 锚点取省会/代表城市（一定落在省域内）；dx/dy 为 SVG 单位手动偏移，
# 用于京津、沪苏浙、粤港澳等密集区避让。缺省 (0,0)。
LABEL = {
    "北京市":           ("北京",   39.90, 116.40,  -6, -11),
    "天津市":           ("天津",   39.15, 117.20,   9,   9),
    "河北省":           ("河北",   38.04, 114.51,   0,   0),
    "山西省":           ("山西",   37.87, 112.55,   0,   0),
    "内蒙古自治区":     ("内蒙古", 40.84, 111.75,   0,   0),
    "辽宁省":           ("辽宁",   41.80, 123.43,   0,   0),
    "吉林省":           ("吉林",   43.88, 125.32,   0,   0),
    "黑龙江省":         ("黑龙江", 45.80, 126.53,   0,   0),
    "上海市":           ("上海",   31.23, 121.47,  13,   1),
    "江苏省":           ("江苏",   32.06, 118.80,   6,   0),
    "浙江省":           ("浙江",   30.27, 120.15,   4,   8),
    "安徽省":           ("安徽",   31.86, 117.28,  -6,   0),
    "福建省":           ("福建",   26.07, 119.30,   0,   0),
    "江西省":           ("江西",   28.68, 115.86,   0,   0),
    "山东省":           ("山东",   36.65, 117.12,   0,   0),
    "河南省":           ("河南",   34.75, 113.63,   0,   0),
    "湖北省":           ("湖北",   30.59, 114.31,   0,   0),
    "湖南省":           ("湖南",   28.23, 112.94,   0,   0),
    "广东省":           ("广东",   23.13, 113.26, -26,  -8),
    "广西壮族自治区":   ("广西",   22.82, 108.32,   0,   0),
    "海南省":           ("海南",   20.04, 110.32,   0, -12),
    "重庆市":           ("重庆",   29.56, 106.55,   0,   0),
    "四川省":           ("四川",   30.66, 104.07,   0,   0),
    "贵州省":           ("贵州",   26.65, 106.63,   0,   0),
    "云南省":           ("云南",   25.04, 102.72,   0,   0),
    "西藏自治区":       ("西藏",   29.65,  91.14,   0,   0),
    "陕西省":           ("陕西",   34.34, 108.94,   0,   0),
    "甘肃省":           ("甘肃",   36.06, 103.83,  10,   6),
    "青海省":           ("青海",   36.62, 101.78,  -6,  -4),
    "宁夏回族自治区":   ("宁夏",   38.49, 106.23,  -4,   6),
    "新疆维吾尔自治区": ("新疆",   43.83,  87.62,   0,   0),
    "台湾省":           ("台湾",   25.03, 121.50,  14,   0),
    "香港特别行政区":   ("香港",   22.32, 114.17,  17,  10),
    "澳门特别行政区":   ("澳门",   22.19, 113.54, -14,  17),
}


def merc_x(lng):
    """Web Mercator 横坐标（弧度，与 merc_y 同量纲）。"""
    return math.radians(lng)


def merc_y(lat):
    """Web Mercator 纵坐标。"""
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def perp_dist(p, a, b):
    """点 p 到线段 ab 的垂直距离（平面近似，输入为经纬度）。"""
    (px, py), (ax, ay), (bx, by) = p, a, b
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def simplify(pts, eps):
    """Douglas-Peucker（迭代实现，避免深递归）。"""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        best, bidx = -1.0, -1
        for k in range(i + 1, j):
            d = perp_dist(pts[k], pts[i], pts[j])
            if d > best:
                best, bidx = d, k
        if best > eps:
            keep[bidx] = True
            stack.append((i, bidx))
            stack.append((bidx, j))
    return [p for p, k in zip(pts, keep) if k]


def ring_area(pts):
    s = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def polygons_of(geom):
    """GeoJSON geometry → [[ring, ring, ...], ...]（MultiPolygon/Polygon）。"""
    t = geom.get("type")
    c = geom.get("coordinates") or []
    if t == "Polygon":
        return [c]
    if t == "MultiPolygon":
        return c
    return []


def to_path(polys, project, close=True):
    """polys → SVG path d。project(lng,lat) → (x,y)。"""
    parts = []
    for poly in polys:
        for ring in poly:
            pts = [(float(p[0]), float(p[1])) for p in ring if len(p) >= 2]
            if len(pts) < 4:
                continue
            if ring_area(pts) < MIN_AREA:
                continue
            pts = simplify(pts, EPS)
            if len(pts) < MIN_RING_PTS:
                continue
            xy = [project(x, y) for x, y in pts]
            d = "M" + " L".join("%.1f %.1f" % (a, b) for a, b in xy)
            parts.append(d + (" Z" if close else ""))
    return " ".join(parts)


def make_projector(bbox, width):
    """按 mercator 生成 (bbox) → (project, proj_params, height)。"""
    lng0, lat0, lng1, lat1 = bbox
    x0, x1 = merc_x(lng0), merc_x(lng1)
    y1, y0 = merc_y(lat1), merc_y(lat0)      # y1=北(上), y0=南(下)
    scale = width / (x1 - x0)
    height = (y1 - y0) * scale

    def project(lng, lat):
        return ((merc_x(lng) - x0) * scale, (y1 - merc_y(lat)) * scale)

    params = {"x0": x0, "x1": x1, "y0": y0, "y1": y1, "scale": scale, "w": width}
    return project, params, height


def check_labels(prov_out, params, inset):
    """标注自检：两两包围盒重叠 / 越出画布 / 压到南海小图。有冲突则报错退出。"""
    W, H, FS = params["w"], params["h"], 8.5
    def box(p):
        w = len(p["t"]) * FS
        return (p["lx"] - w / 2, p["ly"] + 3 - FS, p["lx"] + w / 2, p["ly"] + 3)
    lb = [p for p in prov_out if p.get("t")]
    if not inset:
        return
    iw, ih = inset["proj"]["w"], inset["proj"]["h"]
    IN = (W - iw - 10, H - ih - 10, W - 10, H - 10)
    hit = lambda a, b: a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]

    bad = [(a["t"], b["t"]) for i, a in enumerate(lb) for b in lb[i + 1:] if hit(box(a), box(b))]
    oob = [p["t"] for p in lb if box(p)[0] < 0 or box(p)[2] > W or box(p)[1] < 0 or box(p)[3] > H]
    ovl = [p["t"] for p in lb if hit(box(p), IN)]
    for kind, items in (("重叠", bad), ("越界", oob), ("压住南海小图", ovl)):
        if items:
            raise SystemExit(f"[error] 省名标注{kind}：{items} —— 请调整 LABEL 表的 dx/dy")
    print(f"[china] 标注自检通过：{len(lb)} 个标注无重叠/无越界/不压南海小图")


def main():
    gj = json.loads(SRC.read_text(encoding="utf-8"))
    feats = gj.get("features", [])

    provinces, nanhai = [], []
    for f in feats:
        name = (f.get("properties") or {}).get("name") or ""
        if name:
            provinces.append((name, f["geometry"]))
        else:
            nanhai.append((name, f["geometry"]))

    # 主图 bbox：省级要素（含台湾省、海南岛）；三沙群岛（<17°N）排除，交给南海小图
    xs, ys = [], []
    for _, g in provinces:
        for poly in polygons_of(g):
            for ring in poly:
                for p in ring:
                    lat = float(p[1])
                    if lat < MAIN_MIN_LAT:
                        continue
                    xs.append(float(p[0]))
                    ys.append(lat)
    bbox = (min(xs), min(ys), max(xs), max(ys))
    project, params, height = make_projector(bbox, W)
    params["h"] = round(height, 1)

    prov_out, nolabel = [], []
    for name, g in provinces:
        d = to_path(polygons_of(g), project)
        if not d:
            continue
        item = {"n": name, "d": d}
        lb = LABEL.get(name)
        if lb:
            short, lat, lng, dx, dy = lb
            x, y = project(lng, lat)
            # 标注名（简称）+ 主图 SVG 坐标（前端直接放 text，无需再投影）
            item["t"] = short
            item["lx"] = round(x + dx, 1)
            item["ly"] = round(y + dy, 1)
        else:
            nolabel.append(name)
        prov_out.append(item)

    if nolabel:
        print("[warn] 缺少标注锚点：%s" % "、".join(nolabel))

    # 南海诸岛小图
    inset = None
    if nanhai:
        ixs, iys = [], []
        for _, g in nanhai:
            for poly in polygons_of(g):
                for ring in poly:
                    for p in ring:
                        ixs.append(float(p[0]))
                        iys.append(float(p[1]))
        ibbox = (min(ixs), min(iys), max(ixs), max(iys))
        iproj, iparams, ih = make_projector(ibbox, 150)
        iparams["h"] = round(ih, 1)
        paths = []
        for _, g in nanhai:
            d = to_path(polygons_of(g), iproj)
            if d:
                paths.append(d)
        inset = {"proj": iparams, "paths": paths}

    check_labels(prov_out, params, inset)

    out = {"src": "省级边界 GeoJSON（含台湾省/港澳/南海诸岛·十段线）",
           "proj": params, "provinces": prov_out, "inset": inset}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")

    kb = len(OUT.read_text(encoding="utf-8").encode("utf-8")) / 1024
    nl = sum(1 for p in prov_out if p.get("t"))
    print(f"[china] 省级要素 {len(prov_out)} · 名称标注 {nl} · 南海小图路径 {len(inset['paths']) if inset else 0}")
    print(f"[china] 主图 {params['w']}×{params['h']} · 产出 {OUT.name} {kb:.1f} KB")


if __name__ == "__main__":
    main()
