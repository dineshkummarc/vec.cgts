# -*- coding: utf-8 -*-
"""flowkit — วาดผังงานแบบ swimlane ด้วยสัญลักษณ์ตาม ISO 5807 (Pillow)"""
import os
from PIL import Image, ImageDraw, ImageFont

FONT_DIR = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Microsoft', 'Windows', 'Fonts')
F_REG = os.path.join(FONT_DIR, 'THSarabunNew.ttf')
F_BOLD = os.path.join(FONT_DIR, 'THSarabunNew Bold.ttf')

LW = 380          # ความกว้างช่อง (lane)
HEAD = 84         # ความสูงหัวช่อง
RP = 160          # ระยะห่างแถว
TOP = 16
INK = (34, 34, 34)
MAROON = (110, 28, 40)
LANE_BG = [(255, 255, 255), (247, 244, 242)]
FILL = {
    'term': (236, 226, 228), 'proc': (255, 255, 255), 'dec': (255, 246, 222),
    'doc': (232, 240, 250), 'io': (232, 245, 236), 'manual': (232, 245, 236),
    'pre': (255, 255, 255), 'conn': (255, 255, 255),
}
SIZE = {  # (w, h)
    'term': (290, 84), 'proc': (316, 112), 'dec': (300, 132), 'doc': (316, 112),
    'io': (316, 104), 'manual': (316, 108), 'pre': (316, 112), 'conn': (58, 58),
}

_fcache = {}
def font(sz, bold=False):
    k = (sz, bold)
    if k not in _fcache:
        _fcache[k] = ImageFont.truetype(F_BOLD if bold else F_REG, sz)
    return _fcache[k]


class Node:
    def __init__(s, nid, kind, lane, row, text, step=None, w=None, h=None, note=None, npos='r'):
        s.id, s.kind, s.lane, s.row, s.text, s.step, s.note, s.npos = nid, kind, lane, row, text, step, note, npos
        dw, dh = SIZE[kind]
        s.w, s.h = w or dw, h or dh
        s.cx = lane * LW + LW / 2
        s.cy = HEAD + TOP + row * RP + RP / 2

    @property
    def top(s): return s.cy - s.h / 2
    @property
    def bottom(s): return s.cy + s.h / 2
    @property
    def left(s): return s.cx - s.w / 2
    @property
    def right(s): return s.cx + s.w / 2

    def port(s, side):
        return {'t': (s.cx, s.top), 'b': (s.cx, s.bottom), 'l': (s.left, s.cy), 'r': (s.right, s.cy)}[side]


class Chart:
    def __init__(s, code, lanes, rows):
        s.code, s.lanes, s.rows = code, lanes, rows
        s.nodes, s.edges = {}, []

    def n(s, *a, **k):
        node = Node(*a, **k)
        s.nodes[node.id] = node
        return node

    def e(s, a, b, ex='b', en='t', label=None, via=None, gx=None, lpos=None):
        s.edges.append(dict(a=a, b=b, ex=ex, en=en, label=label, via=via, gx=gx, lpos=lpos))

    # ── geometry helpers ──
    @staticmethod
    def lx(lane, off=0.5):
        """x ภายในช่อง: off 0..1"""
        return lane * LW + LW * off

    def route(s, ed):
        A, B = s.nodes[ed['a']], s.nodes[ed['b']]
        p0, p1 = A.port(ed['ex']), B.port(ed['en'])
        ex, en = ed['ex'], ed['en']
        if ed['via']:
            pts = [p0]
            for v in ed['via']:
                x = p0[0] if v[0] is None else v[0]
                y = p0[1] if v[1] is None else v[1]
                pts.append((x, y))
            last = pts[-1]
            # ปรับจุดสุดท้ายให้ตั้งฉากกับจุดเข้า
            if en in 'tb': pts.append((p1[0], last[1]) if last[0] != p1[0] else last)
            else: pts.append((last[0], p1[1]) if last[1] != p1[1] else last)
            pts.append(p1)
            return _dedupe(pts)
        x0, y0 = p0; x1, y1 = p1
        if ex == 'b' and en == 't':
            if abs(x0 - x1) < 1: return [p0, p1]
            ych = B.top - 24
            return [p0, (x0, ych), (x1, ych), p1]
        if ex in 'lr' and en == 't':
            return [p0, (x1, y0), p1]
        if ex == 'b' and en in 'lr':
            return [p0, (x0, y1), p1]
        if ex in 'lr' and en in 'lr':
            if abs(y0 - y1) < 1: return [p0, p1]
            gx = ed['gx'] if ed['gx'] is not None else (x0 + x1) / 2
            return [p0, (gx, y0), (gx, y1), p1]
        if ex in 'lr' and en == 'b':
            return [p0, (x1, y0), p1]
        if ex == 't' and en == 'b':
            return [p0, p1] if abs(x0 - x1) < 1 else [p0, (x0, (y0 + y1) / 2), (x1, (y0 + y1) / 2), p1]
        return [p0, p1]

    # ── render ──
    def render(s, path, scale=1.0):
        W = len(s.lanes) * LW
        H = HEAD + TOP + s.rows * RP + 24
        img = Image.new('RGB', (int(W), int(H)), 'white')
        d = ImageDraw.Draw(img)
        # lanes
        for i, name in enumerate(s.lanes):
            x0 = i * LW
            d.rectangle([x0, HEAD, x0 + LW, H - 1], fill=LANE_BG[i % 2])
            d.rectangle([x0, 0, x0 + LW, HEAD], fill=MAROON)
            _center_text(d, (x0 + LW / 2, HEAD / 2), name, font(34, True), (255, 255, 255), LW - 20)
        for i in range(len(s.lanes) + 1):
            x = min(i * LW, W - 1)
            d.line([x, 0, x, H], fill=(150, 150, 150), width=2)
        d.rectangle([0, 0, W - 1, H - 1], outline=(90, 90, 90), width=3)
        d.line([0, HEAD, W, HEAD], fill=(90, 90, 90), width=2)
        # edges first
        for ed in s.edges:
            pts = s.route(ed)
            for a, b in zip(pts, pts[1:]):
                d.line([a, b], fill=INK, width=3)
            _arrow(d, pts[-2], pts[-1])
            if ed['label']:
                _edge_label(d, pts, ed)
        # nodes
        for nd in s.nodes.values():
            _shape(d, nd)
            if nd.kind == 'conn':
                _center_text(d, (nd.cx, nd.cy), nd.text, font(34, True), INK, nd.w)
                if nd.note:
                    f = font(26)
                    lines = nd.note.split('\n')
                    lh = 26
                    tw = max(d.textlength(l, font=f) for l in lines)
                    th = lh * len(lines)
                    if nd.npos == 'r':   tx, ty = nd.right + 10, nd.cy - th / 2
                    elif nd.npos == 'l': tx, ty = nd.left - 10 - tw, nd.cy - th / 2
                    elif nd.npos == 'b': tx, ty = nd.cx - tw / 2, nd.bottom + 4
                    else:                tx, ty = nd.cx - tw / 2, nd.top - th - 6
                    for li, ln in enumerate(lines):
                        lw = d.textlength(ln, font=f)
                        xx = tx + (tw - lw) / 2 if nd.npos in 'bt' else (tx + tw - lw if nd.npos == 'l' else tx)
                        d.text((xx, ty + li * lh - 4), ln, font=f, fill=(70, 70, 70))
            else:
                inner = nd.w - 34
                if nd.kind == 'dec': inner = nd.w * 0.64
                if nd.kind in ('io', 'manual'): inner = nd.w - 60
                if nd.kind == 'pre': inner = nd.w - 56
                cy = nd.cy - (8 if nd.kind == 'doc' else 0) + (6 if nd.kind == 'manual' else 0)
                _center_text(d, (nd.cx, cy), nd.text, None, INK, inner, maxh=nd.h - 14)
                if nd.step is not None:
                    _badge(d, nd)
        if scale != 1.0:
            img = img.resize((int(W * scale), int(H * scale)), Image.LANCZOS)
        img.save(path, dpi=(220, 220))
        return img.size


def _dedupe(pts):
    out = [pts[0]]
    for p in pts[1:]:
        if abs(p[0] - out[-1][0]) > 0.5 or abs(p[1] - out[-1][1]) > 0.5:
            out.append(p)
    return out


def _arrow(d, a, b, size=15):
    import math
    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    p1 = (b[0] - size * math.cos(ang - 0.38), b[1] - size * math.sin(ang - 0.38))
    p2 = (b[0] - size * math.cos(ang + 0.38), b[1] - size * math.sin(ang + 0.38))
    d.polygon([b, p1, p2], fill=INK)


def _edge_label(d, pts, ed):
    f = font(27, True)
    lines = ed['label'].split('\n')
    tw = max(d.textlength(l, font=f) for l in lines)
    th = 27 * len(lines)
    x0, y0 = pts[0]
    ex = ed['ex']
    if ed['lpos']:
        lx, ly = x0 + ed['lpos'][0], y0 + ed['lpos'][1]
    elif ex == 'b':
        lx, ly = x0 + 10, y0 + 4
    elif ex == 'r':
        lx, ly = x0 + 10, y0 - th - 6
    elif ex == 'l':
        lx, ly = x0 - tw - 10, y0 - th - 6
    else:
        lx, ly = x0 + 10, y0 - th - 4
    d.rectangle([lx - 4, ly, lx + tw + 4, ly + th + 4], fill=(255, 255, 255))
    for i, l in enumerate(lines):
        d.text((lx, ly + i * 27 - 3), l, font=f, fill=MAROON)


def _shape(d, nd):
    L, T, R, B = nd.left, nd.top, nd.right, nd.bottom
    fill, k, ow = FILL[nd.kind], nd.kind, 3
    if k == 'term':
        d.rounded_rectangle([L, T, R, B], radius=nd.h / 2, fill=fill, outline=INK, width=ow)
    elif k in ('proc',):
        d.rectangle([L, T, R, B], fill=fill, outline=INK, width=ow)
    elif k == 'pre':
        d.rectangle([L, T, R, B], fill=fill, outline=INK, width=ow)
        d.line([L + 16, T, L + 16, B], fill=INK, width=ow)
        d.line([R - 16, T, R - 16, B], fill=INK, width=ow)
    elif k == 'dec':
        pts = [(nd.cx, T), (R, nd.cy), (nd.cx, B), (L, nd.cy)]
        d.polygon(pts, fill=fill)
        d.line(pts + [pts[0]], fill=INK, width=ow, joint='curve')
    elif k == 'io':
        sl = 24
        pts = [(L + sl, T), (R, T), (R - sl, B), (L, B)]
        d.polygon(pts, fill=fill)
        d.line(pts + [pts[0]], fill=INK, width=ow, joint='curve')
    elif k == 'manual':
        pts = [(L, T + 22), (R, T), (R, B), (L, B)]
        d.polygon(pts, fill=fill)
        d.line(pts + [pts[0]], fill=INK, width=ow, joint='curve')
    elif k == 'doc':
        import math
        amp, base = 11, B - 12
        wave = []
        steps = 40
        for i in range(steps + 1):
            x = R - (R - L) * i / steps
            y = base + amp * math.sin(2 * math.pi * i / steps)
            wave.append((x, y))
        pts = [(L, T), (R, T)] + wave
        d.polygon(pts, fill=fill)
        d.line(pts + [pts[0]], fill=INK, width=ow, joint='curve')
    elif k == 'conn':
        d.ellipse([L, T, R, B], fill=fill, outline=INK, width=ow)


def _badge(d, nd):
    r = 17
    if nd.kind == 'dec':
        cx, cy = nd.left + nd.w * 0.22, nd.top + nd.h * 0.2
    elif nd.kind == 'term':
        cx, cy = nd.left + 22, nd.top + 4
    else:
        cx, cy = nd.left + 4, nd.top + 4
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=MAROON, outline=(255, 255, 255), width=2)
    _center_text(d, (cx, cy + 1), str(nd.step), font(28, True), (255, 255, 255), 40)


def _center_text(d, c, text, f, color, maxw, maxh=None):
    """เขียนข้อความหลายบรรทัดกึ่งกลาง (ตัดบรรทัดด้วย \\n) — ลดขนาดอัตโนมัติถ้าเกินกรอบ"""
    lines = text.split('\n')
    if f is None:
        sz = 31
        while sz > 20:
            f = font(sz)
            tw = max(d.textlength(l, font=f) for l in lines)
            th = sz * 0.98 * len(lines)
            if tw <= maxw and (maxh is None or th <= maxh):
                break
            sz -= 1
        else:
            print('  ! ข้อความแน่น:', text.replace('\n', ' | '))
    sz = f.size
    lh = sz * 0.98
    y = c[1] - lh * len(lines) / 2 - sz * 0.12
    for l in lines:
        w = d.textlength(l, font=f)
        d.text((c[0] - w / 2, y), l, font=f, fill=color)
        y += lh


def legend_symbol(kind, path, label=''):
    """รูปสัญลักษณ์เดี่ยว สำหรับตารางคำอธิบายสัญลักษณ์"""
    W, H = 340, 150
    img = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(img)
    w, h = SIZE[kind]
    if kind == 'conn':
        w, h = 70, 70
    nd = Node('x', kind, 0, 0, label, w=min(w, 300), h=min(h, 120))
    nd.cx, nd.cy = W / 2, H / 2
    if kind == 'line':
        pass
    _shape(d, nd)
    if label:
        _center_text(d, (nd.cx, nd.cy - (6 if kind == 'doc' else 0)), label,
                     font(40 if kind == 'conn' else 30, kind == 'conn'), INK, nd.w - 40)
    img.save(path, dpi=(220, 220))


def legend_line(path):
    W, H = 340, 150
    img = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(img)
    d.line([(40, 75), (290, 75)], fill=INK, width=4)
    _arrow(d, (40, 75), (300, 75), size=22)
    img.save(path, dpi=(220, 220))


def legend_badge(path):
    W, H = 340, 150
    img = Image.new('RGB', (W, H), 'white')
    d = ImageDraw.Draw(img)
    nd = Node('x', 'proc', 0, 0, '', w=200, h=80)
    nd.cx, nd.cy = W / 2 + 10, H / 2 + 8
    nd.step = 3
    _shape(d, nd)
    _badge(d, nd)
    img.save(path, dpi=(220, 220))
