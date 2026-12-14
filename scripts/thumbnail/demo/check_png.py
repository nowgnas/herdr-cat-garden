#!/usr/bin/env python3
"""캡처 PNG 검사: 크기가 기대와 같고 거의 단색이 아닌지 본다(표준 라이브러리만 사용).

사용법: check_png.py <png> <너비> <높이>   — 통과하면 0, 아니면 이유를 stderr 에 쓰고 1.
8비트 RGB/RGBA, 비인터레이스 PNG 만 지원한다(herdr-app shot 의 출력 형식).
"""
import struct, sys, zlib
from collections import Counter


def fail(msg):
    print(f"check_png: {msg}", file=sys.stderr)
    sys.exit(1)


def read_png(path):
    data = open(path, "rb").read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        fail("PNG 시그니처가 아님")
    pos, idat, header = 8, [], None
    while pos < len(data):
        length, kind = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat.append(body)
    if header is None:
        fail("IHDR 없음")
    return header, zlib.decompress(b"".join(idat))


def unfilter(raw, width, height, bpp):
    stride, rows, prev = width * bpp, [], bytearray(width * bpp)
    for y in range(height):
        kind, line = raw[y * (stride + 1)], bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for i in range(stride):
            a = line[i - bpp] if i >= bpp else 0
            b = prev[i]
            c = prev[i - bpp] if i >= bpp else 0
            if kind == 1: line[i] = (line[i] + a) & 255
            elif kind == 2: line[i] = (line[i] + b) & 255
            elif kind == 3: line[i] = (line[i] + ((a + b) >> 1)) & 255
            elif kind == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(line)
        prev = line
    return rows


def main():
    path, want_w, want_h = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    (width, height, depth, color, _c, _f, interlace), raw = read_png(path)
    if (width, height) != (want_w, want_h):
        fail(f"크기 {width}x{height} (기대 {want_w}x{want_h})")
    if depth != 8 or color not in (2, 6) or interlace:
        fail(f"지원하지 않는 PNG 형식(depth={depth}, color={color}, interlace={interlace})")
    bpp = 3 if color == 2 else 4
    rows = unfilter(raw, width, height, bpp)
    counts = Counter()
    for y in range(0, height, 2):  # 세로 절반만 훑어도 충분하다
        line = rows[y]
        counts.update(bytes(line[x:x + 3]) for x in range(0, width * bpp, bpp * 2))
    total = sum(counts.values())
    top_share = counts.most_common(1)[0][1] / total
    print(f"check_png: {width}x{height}, 서로 다른 색 {len(counts)}, 최다색 비율 {top_share:.2f}")
    if len(counts) < 100 or top_share > 0.9:
        fail("거의 단색이거나 색이 너무 적음(창이 아직 안 그려졌을 수 있음)")


main()
