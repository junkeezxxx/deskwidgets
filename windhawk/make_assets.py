"""Значок «Пуска» в стиле DeskWidgets: пиксельные окошки Windows.
Три состояния (как выделение в программе — инверсией):
  start.png        — обычный: контуры четырёх окошек
  start-hover.png  — наведение: окошки залиты
  start-active.png — Пуск открыт: белая плитка, окошки вырезаны
Запуск: python windhawk/make_assets.py  → windhawk/assets/*.png
"""
import os
import struct
import zlib

CELL = 8          # px на «пиксель» значка
SIZE = 27         # клеток в картинке (значок 13×13 по центру — остальное поле)
OFF = 7
PANES = [(0, 0), (7, 0), (0, 7), (7, 7)]   # окошки 6×6 с зазором 1
FG = (0xE6, 0xE6, 0xE6, 255)
WHITE = (255, 255, 255, 255)
NONE = (0, 0, 0, 0)


def png(path, px):
    h, w = len(px), len(px[0])
    raw = b''.join(b'\0' + b''.join(bytes(c) for c in row) for row in px)

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def cells(mode):
    g = [[NONE] * SIZE for _ in range(SIZE)]
    if mode == 'active':                          # плитка-инверсия
        for y in range(OFF - 3, OFF + 16):
            for x in range(OFF - 3, OFF + 16):
                g[y][x] = WHITE
    for px_, py_ in PANES:
        for y in range(6):
            for x in range(6):
                edge = x in (0, 5) or y in (0, 5)
                gx, gy = OFF + px_ + x, OFF + py_ + y
                if mode == 'normal':
                    if edge:
                        g[gy][gx] = FG
                elif mode == 'hover':
                    g[gy][gx] = WHITE
                else:
                    g[gy][gx] = NONE
    return g


def scale(g):
    return [[c for c in row for _ in range(CELL)] for row in g for _ in range(CELL)]


if __name__ == '__main__':
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets')
    os.makedirs(out, exist_ok=True)
    for name, mode in (('start', 'normal'), ('start-hover', 'hover'), ('start-active', 'active')):
        png(os.path.join(out, name + '.png'), scale(cells(mode)))
    print('> готово:', out)
