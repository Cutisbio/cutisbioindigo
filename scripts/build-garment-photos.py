#!/usr/bin/env python3
"""
Blugene 으로 염색한 청바지 사진(Japan Blue · Calik Denim) 웹 자산 빌드
=========================================================================

고객이 2026-12-22 채팅으로 준 `Denim_Photos.pdf`(7쪽)에서 청바지 12장(여섯 벌 × 앞 · 뒤)을 꺼내
`public/blugene/garments/` 아래 WebP 로 저장하고 `public/blugene/asset-manifest.json` 에 출처를 적는다.

PDF 의 짜임
- 1쪽은 여섯 벌을 한 장에 모은 목록, 2~7쪽이 한 벌씩(왼쪽 FRONT · 오른쪽 BACK)이다.
- 사진은 벽 앞에서 찍은 원본 JPEG(5712×4284 또는 4032×3024)가 그대로 들어 있고, 배경은 PDF 의
  오려내기 경로(clip path)로 지워져 있다. 그래서 내장 이미지를 꺼내면 배경이 붙어 나온다.
  쪽을 투명 바탕으로 그리면(alpha) 오려낸 모양 그대로 얻는다.

방법
 1. 2~7쪽을 300dpi · 투명 바탕으로 그린다(청바지 한 벌의 높이가 2630px 로 모두 같다 — PDF 가 맞춰 둔 것).
 2. 제목과 FRONT/BACK 글자를 피해 왼쪽 절반 · 오른쪽 절반에서 불투명한 영역의 테두리를 찾아 자른다.
 3. 높이 OUT_HEIGHT 로 줄여(LANCZOS, 알파를 미리 곱해 가장자리에 어두운 테가 생기지 않게) WebP 로 저장한다.

원칙 (scripts/build-blugene-assets.py 와 같다)
- 색보정 · 자동 대비 · 채도 강화를 하지 않는다. 축소만 하고 확대하지 않는다.
- 집게와 종이 태그는 고객이 준 사진 그대로 둔다(지우려면 가려진 허리 부분을 그려 넣어야 한다).
- OUT_HEIGHT 는 화면에 필요한 크기(가장 큰 표시 높이 약 420px × 화소 밀도 2.5)에 맞춘 값이다.
  더 키우면 Japan Blue 견본에 달린 손글씨 태그가 읽히므로 키우지 않는다.

필요: pymupdf, pillow
실행: python scripts/build-garment-photos.py "<Denim_Photos.pdf 경로>"
"""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import pymupdf
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "blugene" / "garments"
MANIFEST = ROOT / "public" / "blugene" / "asset-manifest.json"

RENDER_DPI = 300
OUT_HEIGHT = 1100
WEBP_QUALITY = 90
ALPHA_VISIBLE = 8

# PDF 쪽 번호(1부터) → 파일 이름 앞부분 · 화면 표기
PAGES = {
    2: ("calik-denim-01", "Calik Denim 01"),
    3: ("calik-denim-02", "Calik Denim 02"),
    4: ("calik-denim-03", "Calik Denim 03"),
    5: ("japan-blue-01", "Japan Blue 01"),
    6: ("japan-blue-02", "Japan Blue 02"),
    7: ("japan-blue-03", "Japan Blue 03"),
}
VIEWS = (("front", "앞"), ("back", "뒤"))


def opaque_bbox(alpha: Image.Image, box: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    """box 안에서 보이는 픽셀(알파 > ALPHA_VISIBLE)의 테두리를 쪽 좌표로 돌려준다."""
    region = alpha.crop(box).point(lambda a: 255 if a > ALPHA_VISIBLE else 0)
    found = region.getbbox()
    if found is None:
        raise SystemExit(f"[!] 보이는 픽셀이 없습니다: {box}")
    return (box[0] + found[0], box[1] + found[1], box[0] + found[2], box[1] + found[3])


def shrink(cutout: Image.Image, height: int) -> Image.Image:
    """알파를 미리 곱한 채로 줄인다 — 투명한 픽셀의 색이 가장자리로 번지지 않는다."""
    width = round(cutout.width * height / cutout.height)
    return cutout.convert("RGBa").resize((width, height), Image.LANCZOS).convert("RGBA")


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 1
    pdf_path = Path(sys.argv[1])
    doc = pymupdf.open(pdf_path)
    OUT.mkdir(parents=True, exist_ok=True)

    entries: dict[str, dict] = {}
    for page_no, (stem, label) in PAGES.items():
        pix = doc[page_no - 1].get_pixmap(dpi=RENDER_DPI, alpha=True)
        page = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGBA")
        alpha = page.getchannel("A")
        width, height = page.size
        # 위의 제목과 아래의 FRONT/BACK 글자를 피한다. 청바지가 이 범위나 가운데 선에 닿으면 가정이 깨진 것이다.
        top, bottom, mid = round(height * 0.09), round(height * 0.925), width // 2

        for (view, view_ko), box in zip(VIEWS, ((0, top, mid, bottom), (mid, top, width, bottom))):
            left, upper, right, lower = opaque_bbox(alpha, box)
            if upper <= top or lower >= bottom or (view == "front" and right >= mid) or (view == "back" and left <= mid):
                raise SystemExit(f"[!] {label} {view}: 청바지가 자르는 범위에 닿습니다 — 쪽 짜임이 바뀌었는지 확인하세요.")

            image = shrink(page.crop((left, upper, right, lower)), OUT_HEIGHT)
            dst = OUT / f"{stem}-{view}.webp"
            image.save(dst, "WEBP", quality=WEBP_QUALITY, method=6)
            entries[f"/blugene/garments/{dst.name}"] = {
                "source": (
                    f"고객 제공 — 2026-12-22 채팅 첨부 Denim_Photos.pdf {page_no}쪽 「{label}」의 {view_ko}쪽 사진. "
                    f"쪽을 {RENDER_DPI}dpi · 투명 바탕으로 그려 PDF 의 오려내기 경로 그대로 배경을 뺀 뒤, 높이 "
                    f"{OUT_HEIGHT}px 로 줄여 WebP q{WEBP_QUALITY} 로 저장(색 무변환, 집게 · 종이 태그 그대로). "
                    "방법은 scripts/build-garment-photos.py. 홈 · 염색성능 페이지의 「Blugene 으로 만든 청바지」(GarmentRail)"
                ),
                "width": image.width,
                "height": image.height,
                "bytes": dst.stat().st_size,
            }
            print(f"  {dst.name:32s} {image.width:4d}x{image.height:<5d} {dst.stat().st_size // 1024:4d} KB")

    # 출처 기록 — 파일의 줄바꿈(CRLF)과 2칸 들여쓰기를 그대로 지킨다.
    raw = MANIFEST.read_bytes().decode("utf-8")
    eol = "\r\n" if "\r\n" in raw else "\n"
    manifest = json.loads(raw)
    manifest.update(entries)
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    MANIFEST.write_bytes(text.replace("\n", eol).encode("utf-8"))
    print(f"\n{len(entries)}장을 {OUT.relative_to(ROOT)} 에 저장하고 출처를 기록했습니다.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
