"""Значок «Пуска»: логотип Windows (четыре квадрата), чёткий — рисуется сразу в нужном размере, без масштаба
(в теме Stretch="None": 1 px картинки = 1 px экрана при 100 %). Три состояния, акцент — красный, как у Nothing:
  start.png        — обычный: светло-серые квадраты
  start-hover.png  — наведение: белые квадраты на скруглённой подложке
  start-active.png — Пуск открыт: красные квадраты на подложке
Запуск: python windhawk/make_assets.py [масштаб%]  → windhawk/assets/*.png  (по умолчанию 100; для 125 % — 125)
"""
import os
import struct
import sys
import zlib

SS = 4   # сглаживание подложки: подпикселей на пиксель


def png(path, w, h, px):
    raw = b''.join(b'\0' + b''.join(bytes(px[y * w + x]) for x in range(w)) for y in range(h))

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def rrect_cover(x, y, x0, y0, x1, y1, r):
    """Доля пикселя (x, y), закрытая скруглённым прямоугольником."""
    n = 0
    for sy in range(SS):
        for sx in range(SS):
            px, py = x + (sx + .5) / SS, y + (sy + .5) / SS
            if not (x0 <= px <= x1 and y0 <= py <= y1):
                continue
            cx = min(max(px, x0 + r), x1 - r)
            cy = min(max(py, y0 + r), y1 - r)
            if (px - cx) ** 2 + (py - cy) ** 2 <= r * r:
                n += 1
    return n / SS / SS


def draw(scale, color, plate):
    S = round(40 * scale)                     # размер кнопки Пуска
    sq = round(8 * scale)                     # квадрат логотипа
    gap = max(1, round(1 * scale))
    L = 2 * sq + gap
    o = (S - L) // 2
    px = []
    for y in range(S):
        for x in range(S):
            a = 0.0
            if plate:                         # подложка наведения: белая 8 %, скругление 6
                a = rrect_cover(x, y, 2 * scale, 2 * scale, S - 2 * scale, S - 2 * scale, 6 * scale) * .08
            c = (255, 255, 255)
            inx, iny = x - o, y - o
            if 0 <= inx < L and 0 <= iny < L and (inx < sq or inx >= sq + gap) and (iny < sq or iny >= sq + gap):
                c, a = color, 1.0
            px.append((*c, round(a * 255)))
    return S, px


if __name__ == '__main__':
    scale = (int(sys.argv[1]) if len(sys.argv) > 1 else 100) / 100
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets')
    os.makedirs(out, exist_ok=True)
    for name, color, plate in (('start', (0xE6, 0xE6, 0xE6), False),
                               ('start-hover', (255, 255, 255), True),
                               ('start-active', (0xD7, 0x19, 0x21), True)):
        S, px = draw(scale, color, plate)
        png(os.path.join(out, name + '.png'), S, S, px)
    print('> готово:', out)
