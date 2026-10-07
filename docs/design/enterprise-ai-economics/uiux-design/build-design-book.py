"""32개 정적 시안을 한국어 PDF로 묶습니다. 원본 이미지 픽셀은 변경하지 않습니다.

실행:
  python build-design-book.py
  python build-design-book.py --render

기본 출력: output/pdf/enterprise-screen-design-book.pdf
렌더·검사 자료: tmp/pdf/
이미지가 하나라도 없으면 기존 PDF를 덮어쓰지 않고 종료합니다.
--render는 pdftoppm으로 전체 페이지를 렌더하고 검토용 축소 목록을 만듭니다.
PDF의 생성·렌더 성공은 브라우저·코드·권한·고객 성과 검증이 아닙니다.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import sys
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A3, A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "output/pdf/enterprise-screen-design-book.pdf"
TMP = ROOT / "tmp/pdf"
FONT = Path("C:/Windows/Fonts/malgun.ttf")
BOLD_FONT = Path("C:/Windows/Fonts/malgunbd.ttf")
NAVY = colors.HexColor("#0b2a4f")
GRAY = colors.HexColor("#475569")
LINE = colors.HexColor("#dbe2ea")
STATIC_NOTE = "정적 시안 - 실제 저장·승인·브라우저·코드·고객 성과 검증이 아닙니다."
DATA_NOTES = {
    "S01": "B+C+S 11,000,000원·150시간. 예산 1,000,000원 초과, 승인 전.",
    "S02": "B 직접 계획 5,000,000원·80시간. S 3,000,000원·40시간은 별도 원천.",
    "S03": "B+S 추가 현금 8,000,000원·120시간. 기존 업무 원가·품질 미확인.",
    "S04": "B 직접 현금 계획 5,000,000원. 기간 원가·전체 TCA·결과 단가 미산정.",
    "S05": "별도 월간 문의 사례. 시간 차이는 현금 절감이 아니며 초기 투자에 합산하지 않습니다.",
    "S06": "S 원천 3,000,000원·40시간은 한 번만 반영. 사용량·배부·운영 용량 미확인.",
    "S07": "B 가상 지급 합계 5,000,000원. 체결 전, 해지·갱신·잔여 의무 미확인.",
    "S08": "편집 B+C+S 11,000,000원·150시간. 저장 A+C+S 10,000,000원·130시간.",
    "S09": "고정 A+C+S 10,000,000원·130시간. 품질 미확인·프로젝트 예산 미연결·승인 전.",
    "S10": "B 실행 전·실제 청구 미입수. 계획 5,000,000원은 절감액이 아닙니다.",
    "S11": "별도 상품 사례. 예상 수익 18,000,000원·비용 9,000,000원은 실현 ROI가 아닙니다.",
}
STATE_PURPOSES = {
    "K01": "자료가 없는 검토에서 필요한 범위·한도·후보를 등록하는 다음 행동을 안내합니다.",
    "K02": "현재 평가 처리와 직전 고정 결과를 구분하고 중복 고정·가짜 성공을 막습니다.",
    "K03": "확인된 부분합·미확인 공수·빠진 결과 분모와 필요한 자료를 구분합니다.",
    "K04": "허용 메타데이터만 제공하고 제한된 금액·차액·순위·원문을 노출하지 않습니다.",
    "K05": "저장 당시 결과를 유지하며 현재 근거의 철회와 새 평가 필요를 설명합니다.",
    "K06": "기간·품질·비용 경계가 다른 대안의 동일 조건 순위 생성을 보류합니다.",
    "K07": "편집값을 보존하고 최신 저장 상태와 비교하며 자동 덮어쓰기를 하지 않습니다.",
    "K08": "구조·허용 공개 참조만 새 고객 공간에 연결하고 합성 내부 관측값은 제외합니다.",
    "K09": "수집 실패를 실제 0값과 구분하고 재시도·과거 결과·측정 계획을 제공합니다.",
}
STATE_NOTES = {
    "K01": "빈 상태 예시입니다. 가상 프로젝트·0원 합계로 채우지 않습니다.",
    "K02": "직전 A+C+S 10,000,000원·130시간은 현재 평가 결과가 아닙니다.",
    "K03": "알려진 현금 계획 5,000,000원. 전체 TCA·결과당 비용은 미산정입니다.",
    "K04": "권한 제한 예시에는 민감 금액·비율·순위를 출력하지 않습니다.",
    "K05": "5,000,000원은 저장 당시 합성 계획. 현재 철회는 과거 승인을 자동 변경하지 않습니다.",
    "K06": "3개월 B+S와 12개월 운영안의 참고 비교이며 경제성 우위를 확정하지 않습니다.",
    "K07": "내 편집 A+C+S와 저장된 B+C+S의 차이는 합성 충돌 사례입니다.",
    "K08": "고객 자료 미입수 상태로 시작하며 합성 성과를 실제 자료로 승격하지 않습니다.",
    "K09": "B 계획 5,000,000원·실제 청구 미입수·차이 미산정입니다.",
}


def ordered_jobs(jobs: list[dict]) -> list[dict]:
    group = {"desktop": 0, "mobile": 1, "state": 2, "print": 3}
    return sorted(jobs, key=lambda job: (group[job["device"]], job["id"]))


def load_inputs() -> tuple[dict, str, list[dict], dict[str, str]]:
    manifest = json.loads((ROOT / "screens/manifest.json").read_text(encoding="utf-8"))
    catalog = (ROOT / "SCREEN-CATALOG.md").read_text(encoding="utf-8")
    jobs = ordered_jobs(manifest["jobs"])
    expected = {f"S{i:02}-{device}" for i in range(1, 12) for device in ("desktop", "mobile")}
    expected |= {f"K{i:02}" for i in range(1, 10)} | {"P01"}
    ids = [job["id"] for job in jobs]
    if len(ids) != 32 or set(ids) != expected:
        raise ValueError("manifest의 11+11+9+1 이미지 ID 범위가 맞지 않습니다.")
    purposes = {}
    for screen in (f"S{i:02}" for i in range(1, 12)):
        match = re.search(rf"^### {screen} .*?\n(.*?)(?=^### |^## |\Z)", catalog, re.M | re.S)
        purpose = re.search(r"\*\*목적·주요 정보:\*\*\s*(.*)", match.group(1)) if match else None
        if not purpose:
            raise ValueError(f"SCREEN-CATALOG에서 {screen} 목적 요약을 찾지 못했습니다.")
        purposes[screen] = purpose.group(1).split(". ", 1)[0].rstrip(".") + "."
    return manifest, catalog, jobs, purposes


def load_images(jobs: list[dict]) -> tuple[dict[str, dict], list[str]]:
    missing = []
    images = {}
    for job in jobs:
        path = (ROOT / job["path"]).resolve()
        if not path.is_relative_to(ROOT / "screens"):
            raise ValueError(f"허용 이미지 폴더 밖의 경로입니다: {job['id']}")
        if not path.is_file():
            missing.append(job["id"])
            continue
        raw = path.read_bytes()
        with Image.open(io.BytesIO(raw)) as source:
            source.load()
            size = source.size
        images[job["id"]] = {
            "bytes": raw,
            "size": size,
            "sha256": hashlib.sha256(raw).hexdigest(),
            "path": job["path"],
        }
    return images, missing


def paragraph(pdf: canvas.Canvas, text: str, x: float, top: float, width: float,
              font_size: float = 10, bold: bool = False, color=GRAY, minimum_bottom: float = 30) -> float:
    style = ParagraphStyle(
        "Korean", fontName="MalgunBold" if bold else "Malgun",
        fontSize=font_size, leading=font_size * 1.5, textColor=color,
        wordWrap="CJK", spaceBefore=0, spaceAfter=0,
    )
    item = Paragraph(escape(text), style)
    _, height = item.wrap(width, 2000)
    if top - height < minimum_bottom:
        raise ValueError("한국어 설명이 페이지 영역을 벗어납니다.")
    item.drawOn(pdf, x, top - height)
    return height


def footer(pdf: canvas.Canvas, width: float, number: int, total: int) -> None:
    pdf.setStrokeColor(LINE)
    pdf.line(30, 31, width - 30, 31)
    paragraph(pdf, "정적 설계 자료 · 합성 예시 · 구현·운영 검증 별도", 30, 24, width - 130, 8, minimum_bottom=0)
    pdf.setFont("Malgun", 8)
    pdf.setFillColor(GRAY)
    pdf.drawRightString(width - 30, 14, f"{number} / {total}")


def cover(pdf: canvas.Canvas, total: int, purposes: dict[str, str]) -> None:
    width, height = A4
    pdf.setPageSize(A4)
    x, top, text_width = 38, height - 42, width - 76
    top -= paragraph(pdf, "Enterprise AI 경제성", x, top, text_width, 24, True, NAVY) + 2
    top -= paragraph(pdf, "화면 시안 설계집", x, top, text_width, 24, True, NAVY) + 18
    top -= paragraph(pdf, "전사 투자·예산 배분 중심 · 정적 시안 명세 · 2026-10-07", x, top, text_width, 11) + 10
    top -= paragraph(pdf, "11개 데스크톱 + 11개 모바일 + 9개 공통 상태 + 1개 고정 보고서", x, top, text_width, 11, True) + 12
    top -= paragraph(pdf, STATIC_NOTE, x, top, text_width, 10) + 8
    top -= paragraph(pdf, "이미지는 원본 비율로 배치했습니다. 합성 수치는 실제 고객의 사용량·계약·성과나 구매 의향을 뜻하지 않습니다. 이미지에 표시된 저장·선택·승인은 구현할 행동의 설명입니다.", x, top, text_width, 10) + 14
    top -= paragraph(pdf, "대표 흐름: 투자 묶음 → 선택 조합과 제약 → 하위 안건·근거 → 고정 검토 → 별도 승인·후속 확인", x, top, text_width, 10, True) + 14
    titles = [
        "S01 전사 현황", "S02 업무 상세", "S03 안건 비교", "S04 비용과 결과",
        "S05 업무 운영", "S06 공유 자원", "S07 계약과 현금", "S08 투자 조합",
        "S09 검토와 승인", "S10 실적과 후속", "S11 고객 제공 조건",
    ]
    for title in titles:
        sid = title[:3]
        top -= paragraph(pdf, title + " - " + purposes[sid], x, top, text_width, 9) + 6
    top -= 10
    paragraph(pdf, "자료 범위: 초기 실증의 추가 현금 계획과 별도 월간 업무·상품 사례를 구분합니다. 전체 TCA·기간 원가·실현 ROI가 미확인이면 생성하지 않습니다. 원본 명세: SCREEN-CATALOG.md, screens/manifest.json.", x, top, text_width, 9)
    footer(pdf, width, 1, total)
    pdf.showPage()


def image_page(pdf: canvas.Canvas, job: dict, image: dict, purposes: dict[str, str],
               page: int, total: int) -> dict:
    portrait = job["device"] == "mobile"
    page_size = A4 if portrait else landscape(A3)
    width, height = page_size
    pdf.setPageSize(page_size)
    pdf.bookmarkPage(job["id"])
    pdf.addOutlineEntry(f"{job['id']} {job['title']}", job["id"], 0)
    margin = 28 if portrait else 34
    top = height - margin
    text_width = width - 2 * margin
    label = {"desktop": "데스크톱", "mobile": "모바일", "state": "공통 상태", "print": "고정 보고서"}[job["device"]]
    top -= paragraph(pdf, f"{job['id']} · {job['title']} · {label}", margin, top, text_width, 14 if portrait else 17, True, NAVY) + 5
    if job["device"] == "state":
        purpose, note = STATE_PURPOSES[job["id"]], STATE_NOTES[job["id"]]
    elif job["device"] == "print":
        purpose = "S09와 같은 고정 A+C+S의 범위·이유·미확인·승인 전 상태를 전달합니다."
        note = "10,000,000원·130시간은 초기 현금 계획입니다. 전체 TCA·실현 성과가 아닙니다."
    else:
        purpose, note = purposes[job["screen"]], DATA_NOTES[job["screen"]]
    for text in ("목적: " + purpose, "자료 범위: " + job["scope"] + ". " + note, STATIC_NOTE):
        top -= paragraph(pdf, text, margin, top, text_width, 8.5 if portrait else 10) + 3
    top -= 8
    bottom = 42
    box_width, box_height = text_width, top - bottom
    source_width, source_height = image["size"]
    scale = min(box_width / source_width, box_height / source_height)
    draw_width, draw_height = source_width * scale, source_height * scale
    x = margin + (box_width - draw_width) / 2
    y = bottom + (box_height - draw_height) / 2
    if box_height <= 0:
        raise ValueError(f"이미지 배치 영역이 없습니다: {job['id']}")
    pdf.drawImage(ImageReader(io.BytesIO(image["bytes"])), x, y, draw_width, draw_height, mask="auto")
    footer(pdf, width, page, total)
    pdf.showPage()
    return {"page": page, "id": job["id"], "title": job["title"], "sourcePath": image["path"],
            "sourceSha256": image["sha256"], "sourcePixels": list(image["size"]),
            "pagePoints": [width, height], "imageBoundsPoints": [x, y, draw_width, draw_height]}


def render_pdf(output: Path, page_records: list[dict]) -> dict:
    executable = shutil.which("pdftoppm")
    if not executable:
        raise RuntimeError("pdftoppm을 찾을 수 없습니다. PDF는 보존했지만 렌더 검증은 미실행입니다.")
    render_dir = TMP / "rendered"
    render_dir.mkdir(parents=True, exist_ok=True)
    prefix = render_dir / "page"
    subprocess.run([executable, "-png", "-scale-to", "640", str(output), str(prefix)], check=True)
    pages = sorted(render_dir.glob("page-*.png"), key=lambda p: int(p.stem.split("-")[-1]))
    if len(pages) != 33:
        raise RuntimeError(f"전체 렌더 페이지 수가 다릅니다: {len(pages)}")
    cell_width, cell_height, columns = 210, 220, 6
    sheet = Image.new("RGB", (columns * cell_width, math.ceil(len(pages) / columns) * cell_height), "#eef2f6")
    pen = ImageDraw.Draw(sheet)
    font = ImageFont.truetype(str(FONT), 12)
    ids = ["표지"] + [record["id"] for record in page_records]
    for index, path in enumerate(pages):
        left, top = (index % columns) * cell_width, (index // columns) * cell_height
        with Image.open(path) as rendered:
            thumb = rendered.convert("RGB")
            thumb.thumbnail((cell_width - 12, cell_height - 28), Image.Resampling.LANCZOS)
            sheet.paste(thumb, (left + (cell_width - thumb.width) // 2, top + 6))
        pen.text((left + 8, top + cell_height - 20), f"{index + 1:02} {ids[index]}", font=font, fill="#0b2a4f")
    contact = TMP / "all-pages-contact.png"
    sheet.save(contact)
    # 대표 페이지는 최종 PDF에서 렌더합니다. 원본 시안 파일은 변경하지 않습니다.
    representative_ids = ["S05-desktop", "S08-desktop", "S09-mobile", "K04", "P01"]
    representative_files = []
    for target in representative_ids:
        record = next(record for record in page_records if record["id"] == target)
        number = str(record["page"])
        target_prefix = TMP / f"representative-{target}"
        subprocess.run([executable, "-f", number, "-l", number, "-png", "-scale-to", "1600",
                        "-singlefile", str(output), str(target_prefix)], check=True)
        representative_files.append(str(target_prefix.with_suffix(".png")))
    return {"renderedPageCount": len(pages), "contactSheet": str(contact), "representativeFiles": representative_files,
            "visualInspection": "pending_human_or_agent_review"}


def validate_text(output: Path) -> dict:
    try:
        from pypdf import PdfReader
    except ImportError:
        return {"textValidation": "not_run", "reason": "pypdf is unavailable"}
    reader = PdfReader(str(output))
    if len(reader.pages) != 33:
        raise ValueError("최종 PDF의 페이지 수가 33이 아닙니다.")
    texts = [page.extract_text() or "" for page in reader.pages]
    if not all("정적" in text and "합성" in text for text in texts):
        raise ValueError("페이지의 정적·합성 한국어 설명을 추출하지 못했습니다.")
    return {"textValidation": "passed", "pageCount": len(texts), "koreanCaptions": "extractable_on_all_pages",
            "imageText": "not verified by PDF text extraction"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--render", action="store_true", help="최종 PDF 전체 렌더와 대표 페이지·축소 목록 생성")
    args = parser.parse_args()
    manifest, catalog, jobs, purposes = load_inputs()
    images, missing = load_images(jobs)
    if missing:
        print(json.dumps({"status": "blocked_missing_images", "missing": missing,
                          "existingPdfPreserved": True, "expectedImages": 32}, ensure_ascii=False))
        return 2
    if not FONT.is_file():
        raise FileNotFoundError("한국어 글꼴 C:/Windows/Fonts/malgun.ttf가 없습니다.")
    pdfmetrics.registerFont(TTFont("Malgun", str(FONT)))
    pdfmetrics.registerFont(TTFont("MalgunBold", str(BOLD_FONT if BOLD_FONT.exists() else FONT)))
    TMP.mkdir(parents=True, exist_ok=True)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = TMP / "enterprise-screen-design-book.build.pdf"
    pdf = canvas.Canvas(str(temporary), pagesize=A4, pageCompression=1, invariant=1)
    pdf.setTitle("Enterprise AI 경제성 화면 시안 설계집")
    pdf.setSubject("32개 합성 정적 시안과 SCREEN-CATALOG 요약; 실제 구현·승인·브라우저 검증 별도")
    pdf.setAuthor("AI 비용 의사결정 대시보드")
    cover(pdf, 33, purposes)
    records = [image_page(pdf, job, images[job["id"]], purposes, i + 2, 33) for i, job in enumerate(jobs)]
    pdf.save()
    text_check = validate_text(temporary)
    # 모든 이미지를 읽고 문서를 완성한 뒤 기존 출력물을 교체합니다.
    temporary.replace(OUTPUT)
    result = {"status": "generated_static_design_book", "output": str(OUTPUT), "pageCount": 33,
              "imageCount": 32, "sourcePixelsEdited": False, "sourceManifestScope": manifest.get("scope"),
              "catalogSha256": hashlib.sha256(catalog.encode("utf-8")).hexdigest(),
              "validation": text_check, "pages": records, "browserAndImplementationValidation": "not_run"}
    if args.render:
        result["render"] = render_pdf(OUTPUT, records)
    (TMP / "design-book-validation.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in result.items() if key != "pages"}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as exc:
        print(json.dumps({"status": "failed", "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        raise SystemExit(1)
