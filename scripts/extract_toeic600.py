#!/usr/bin/env python3
"""Extract all 50 lessons from 600-Essential-Words-For-The-TOEIC-Test.pdf via Windows OCR.

Outputs:
  - backend/src/main/resources/data/lessons/lesson-{1..50}.json
  - frontend/public/images/lessons/lesson-{1..50}.jpg
"""

from __future__ import annotations

import asyncio
import json
import re
import sys
from pathlib import Path
from typing import Any

import pymupdf
from PIL import Image
from winrt.windows.graphics.imaging import BitmapDecoder
from winrt.windows.media.ocr import OcrEngine
from winrt.windows.storage.streams import DataWriter, InMemoryRandomAccessStream

ROOT = Path(r"c:\CODE\hieng")
PDF_PATH = ROOT / "600-Essential-Words-For-The-TOEIC-Test.pdf"
OUT_LESSONS = ROOT / "backend" / "src" / "main" / "resources" / "data" / "lessons"
OUT_IMAGES = ROOT / "frontend" / "public" / "images" / "lessons"
CACHE_DIR = ROOT / "scripts" / ".ocr_cache"

COMMON_TYPOS = [
    (re.compile(r"\bOffce\b"), "Office"),
    (re.compile(r"\boffce\b"), "office"),
    (re.compile(r"\bforrn\b"), "form"),
    (re.compile(r"\bForrn\b"), "Form"),
    (re.compile(r"\bforrns\b"), "forms"),
    (re.compile(r"\bsewice\b"), "service"),
    (re.compile(r"\bSewice\b"), "Service"),
    (re.compile(r"\bsewices\b"), "services"),
    (re.compile(r"\bcon&act\b"), "contract"),
    (re.compile(r"\bCon&act\b"), "Contract"),
    (re.compile(r"\bag•eement\b"), "agreement"),
    (re.compile(r"\bAg•eement\b"), "Agreement"),
    (re.compile(r"\bdetaited\b"), "detailed"),
    (re.compile(r"\biast\b"), "last"),
    (re.compile(r"\btbe\b"), "the"),
    (re.compile(r"\bTbe\b"), "The"),
    (re.compile(r"\bwbich\b"), "which"),
    (re.compile(r"\bwlth\b"), "with"),
    (re.compile(r"\bthls\b"), "this"),
    (re.compile(r"\bESSENTtAL\b"), "ESSENTIAL"),
    (re.compile(r"\bESSENffAL\b"), "ESSENTIAL"),
    (re.compile(r"ﬁ"), "fi"),
    (re.compile(r"ﬂ"), "fl"),
    (re.compile(r"’"), "'"),
    (re.compile(r"‘"), "'"),
    (re.compile(r"“"), '"'),
    (re.compile(r"”"), '"'),
    (re.compile(r"—"), "—"),
]


def lesson_base_page(lesson_id: int) -> int:
    """1-indexed PDF base page for lesson 1..50."""
    group = (lesson_id - 1) // 5
    offset = (lesson_id - 1) % 5
    return 13 + group * 32 + offset * 6


def clean_text(text: str) -> str:
    if not text:
        return ""
    for pat, rep in COMMON_TYPOS:
        text = pat.sub(rep, text)
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def dehyphenate(text: str) -> str:
    return re.sub(r"([A-Za-z])-\s+([a-z])", r"\1\2", text)


async def ocr_page_cached(
    doc: pymupdf.Document,
    engine: OcrEngine,
    page_no: int,
    dpi: int,
) -> dict[str, Any]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / f"p{page_no}_d{dpi}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))

    pix = doc[page_no - 1].get_pixmap(dpi=dpi)
    buf = pix.tobytes("png")
    stream = InMemoryRandomAccessStream()
    writer = DataWriter(stream)
    writer.write_bytes(buf)
    await writer.store_async()
    stream.seek(0)
    decoder = await BitmapDecoder.create_async(stream)
    bmp = await decoder.get_software_bitmap_async()
    result = await engine.recognize_async(bmp)

    words = []
    for ln in result.lines:
        for wd in ln.words:
            r = wd.bounding_rect
            words.append(
                [round(r.x, 1), round(r.y, 1), round(r.width, 1), round(r.height, 1), wd.text]
            )

    payload = {"w": pix.width, "h": pix.height, "words": words}
    cache_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return payload


def group_lines(words: list[list[Any]], y_tol: float | None = None) -> list[list[list[Any]]]:
    if not words:
        return []
    if y_tol is None:
        heights = sorted(w[3] for w in words if w[3] > 2)
        med_h = heights[len(heights) // 2] if heights else 20.0
        y_tol = max(8.0, med_h * 0.55)

    ordered = sorted(words, key=lambda t: (t[1] + t[3] / 2.0, t[0]))
    lines: list[list[list[Any]]] = []
    cur = [ordered[0]]
    cur_y = ordered[0][1] + ordered[0][3] / 2.0

    for wd in ordered[1:]:
        cy = wd[1] + wd[3] / 2.0
        if abs(cy - cur_y) <= y_tol:
            cur.append(wd)
            cur_y = sum(x[1] + x[3] / 2.0 for x in cur) / len(cur)
        else:
            lines.append(sorted(cur, key=lambda t: t[0]))
            cur = [wd]
            cur_y = cy
    lines.append(sorted(cur, key=lambda t: t[0]))
    return lines


def line_text(line: list[list[Any]], gap_px: float | None = None) -> str:
    if not line:
        return ""
    if gap_px is None:
        return " ".join(w[4] for w in line)
    parts = [line[0][4]]
    for prev, cur in zip(line, line[1:]):
        dx = cur[0] - (prev[0] + prev[2])
        if dx >= gap_px:
            parts.append("_____")
        parts.append(cur[4])
    return " ".join(parts)


def line_y(line: list[list[Any]]) -> float:
    return sum(w[1] + w[3] / 2.0 for w in line) / len(line)


def find_split_x(
    words: list[list[Any]],
    page_w: float,
    default_ratio: float = 0.49,
    snap_right_q: bool = False,
) -> float:
    """Find a vertical column gutter near the center of the page."""
    if len(words) < 10:
        return page_w * default_ratio
    if snap_right_q:
        # Snap just left of right-column question-number tokens (e.g. "6.", "9.", "15.", "22.")
        right_q_tokens = [
            wd for wd in words
            if wd[0] > page_w * 0.45 and wd[0] < page_w * 0.56 and re.match(r"^\d{1,2}[.,:]$", wd[4])
        ]
        if right_q_tokens:
            snapped = min(wd[0] for wd in right_q_tokens) - 10.0
            return max(page_w * 0.42, min(page_w * 0.55, snapped))

    lo = int(page_w * 0.44)
    hi = int(page_w * 0.54)
    bins = [0] * (hi - lo + 1)
    for x, y, w, h, _ in words:
        a = max(lo, int(x))
        b = min(hi, int(x + w))
        for i in range(a, b + 1):
            bins[i - lo] += 1
    min_val = min(bins)
    threshold = min_val
    best_start, best_len = int(page_w * default_ratio) - lo, 0
    cur_start, cur_len = 0, 0
    for idx, val in enumerate(bins):
        if val <= threshold:
            if cur_len == 0:
                cur_start = idx
            cur_len += 1
            if cur_len > best_len:
                best_start, best_len = cur_start, cur_len
        else:
            cur_len = 0
    if best_len >= 8:
        return float(lo + best_start + best_len / 2.0)
    return page_w * default_ratio


VERIFIED_CHOICE_FIXES: dict[tuple[int, int], list[dict[str, str]]] = {
    (7, 12): [
        {"letter": "A", "text": "physique"},
        {"letter": "B", "text": "physicality"},
        {"letter": "C", "text": "physical"},
        {"letter": "D", "text": "physically"},
    ],
    (14, 15): [
        {"letter": "A", "text": "retires"},
        {"letter": "B", "text": "retirement"},
        {"letter": "C", "text": "retired"},
        {"letter": "D", "text": "retiree"},
    ],
    (40, 14): [
        {"letter": "A", "text": "nerve"},
        {"letter": "B", "text": "nervousness"},
        {"letter": "C", "text": "nervous"},
        {"letter": "D", "text": "nervously"},
    ],
    (5, 18): [
        {"letter": "A", "text": "accommodate"},
        {"letter": "B", "text": "accommodating"},
        {"letter": "C", "text": "accommodations"},
        {"letter": "D", "text": "accommodates"},
    ],
    (7, 16): [
        {"letter": "A", "text": "reduce"},
        {"letter": "B", "text": "reducing"},
        {"letter": "C", "text": "reducible"},
        {"letter": "D", "text": "reduction"},
    ],
    (13, 16): [
        {"letter": "A", "text": "success"},
        {"letter": "B", "text": "succeed"},
        {"letter": "C", "text": "successful"},
        {"letter": "D", "text": "successfully"},
    ],
    (21, 16): [
        {"letter": "A", "text": "deduct"},
        {"letter": "B", "text": "deducted"},
        {"letter": "C", "text": "are deducted"},
        {"letter": "D", "text": "are deducting"},
    ],
    (34, 17): [
        {"letter": "A", "text": "outlay"},
        {"letter": "B", "text": "output"},
        {"letter": "C", "text": "outage"},
        {"letter": "D", "text": "outlet"},
    ],
    (46, 16): [
        {"letter": "A", "text": "will refer"},
        {"letter": "B", "text": "did refer"},
        {"letter": "C", "text": "referred"},
        {"letter": "D", "text": "refers"},
    ],
    (48, 16): [
        {"letter": "A", "text": "alter"},
        {"letter": "B", "text": "alternate"},
        {"letter": "C", "text": "alternative"},
        {"letter": "D", "text": "alternatively"},
    ],
    (48, 17): [
        {"letter": "A", "text": "policy"},
        {"letter": "B", "text": "police"},
        {"letter": "C", "text": "politic"},
        {"letter": "D", "text": "polite"},
    ],
    (40, 5): [
        {"letter": "A", "text": "$4"},
        {"letter": "B", "text": "$9"},
        {"letter": "C", "text": "$13"},
        {"letter": "D", "text": "$30"},
    ],
    (43, 9): [
        {"letter": "A", "text": "$3"},
        {"letter": "B", "text": "$13"},
        {"letter": "C", "text": "$25"},
        {"letter": "D", "text": "$30"},
    ],
    (33, 20): [
        {"letter": "A", "text": "$0"},
        {"letter": "B", "text": "$3"},
        {"letter": "C", "text": "$4.50"},
        {"letter": "D", "text": "$30"},
    ],
    (44, 21): [
        {"letter": "A", "text": "$3.50"},
        {"letter": "B", "text": "$5"},
        {"letter": "C", "text": "$10"},
        {"letter": "D", "text": "$35"},
    ],
}


def extract_photos(doc: pymupdf.Document) -> tuple[int, list[int]]:
    OUT_IMAGES.mkdir(parents=True, exist_ok=True)
    ok = 0
    bad: list[int] = []
    for lesson_id in range(1, 51):
        pno = lesson_base_page(lesson_id) + 3
        page = doc[pno - 1]
        imgs = page.get_images(full=True)
        candidates = []
        for img in imgs:
            xref = img[0]
            try:
                base = doc.extract_image(xref)
                w, h = base["width"], base["height"]
                # Skip full-page scan image (typically > 1000px wide & tall)
                if w >= 120 and h >= 90 and not (w > 1000 and h > 1300):
                    candidates.append((w * h, xref, base))
            except Exception:
                continue

        if not candidates:
            bad.append(lesson_id)
            continue

        candidates.sort(key=lambda t: t[0])
        # Pick smallest reasonable non-tiny embedded photo (typically ~408x304)
        chosen = candidates[0][2]
        for area, _, info in candidates:
            if area >= 25000:
                chosen = info
                break

        out_path = OUT_IMAGES / f"lesson-{lesson_id}.jpg"
        try:
            from io import BytesIO

            pil_img = Image.open(BytesIO(chosen["image"])).convert("RGB")
            pil_img.save(out_path, "JPEG", quality=90)
            ok += 1
        except Exception:
            bad.append(lesson_id)
    return ok, bad


def normalize_key_num(tok: str) -> int | None:
    s = tok.strip()
    s = s.replace("O", "0").replace("o", "0")
    s = s.replace("I", "1").replace("l", "1").replace("|", "1").replace("!", "1")
    s = s.replace("S", "5")
    if s.isdigit():
        return int(s)
    return None


def parse_cloze_key(text: str) -> dict[str, str]:
    t = clean_text(text)
    t = re.sub(r"Words\s+[iI]n\s+Context\s*:?", "", t, flags=re.I)
    # Normalize OCR numbers like IO. -> 10., II. -> 11., I. -> 1., l. -> 1., 9, -> 9.
    t = re.sub(r"(?:^|\s)([Il|!]{1,2}|IO|I0|lO|\d{1,2})\s*[.,:;]\s*", lambda m: f" {normalize_key_num(m.group(1))}. " if normalize_key_num(m.group(1)) is not None else m.group(0), t)
    # Sometimes OCR gives "12 word" or "11word"
    t = re.sub(r"(?:^|\s)(1[0-2]|[1-9])\s+(?=[A-Za-z])", r" \1. ", t)
    # Normalize duplicate dot
    t = re.sub(r"(\d{1,2})\.\s*\.", r"\1.", t)

    matches = list(re.finditer(r"(?:^|\s)(\d{1,2})\.\s*", t))
    raw_items: list[tuple[int, str]] = []
    for i, m in enumerate(matches):
        num = int(m.group(1))
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(t)
        val = t[start:end].strip(" .,;:")
        val = re.sub(r"\s+", " ", val)
        if val:
            raw_items.append((num, val))

    # Repair known OCR jump like 10 -> 21, 22 -> should be 11, 12
    answers: dict[str, str] = {}
    if len(raw_items) == 12:
        for idx, (_, val) in enumerate(raw_items, start=1):
            answers[str(idx)] = val
    else:
        for num, val in raw_items:
            if 1 <= num <= 12:
                answers[str(num)] = val
            elif num in (21, 22) and str(num - 10) not in answers:
                answers[str(num - 10)] = val
    return answers


def parse_practice_key(text: str) -> dict[str, str]:
    t = clean_text(text)
    t = re.sub(r"Word\s+Practice\s*:?", "", t, flags=re.I)
    # Fix OCR letter/digit swaps in numbers (1B. -> 18., IO. -> 10., I. -> 1.) and letters (17.0 -> 17. D)
    t = re.sub(r"\b1B\s*[.,:;]?", "18. ", t)
    t = re.sub(r"(\d{1,2})\s*[.,:;]\s*0(?=\s|$)", r"\1. D", t)
    t = re.sub(
        r"(?:^|\s)([Il|!]{1,2}|IO|I0|lO|2[0-3]|1[0-9]|[1-9])\s*[.,:;]?\s*([A-Da-d])(?=\s|$|[.,;:])",
        lambda m: f" {normalize_key_num(m.group(1))}. {m.group(2).upper()} "
        if normalize_key_num(m.group(1))
        else m.group(0),
        t,
    )
    matches = list(re.finditer(r"(\d{1,2})\.\s*([A-D])(?=\s|$)", t))
    answers: dict[str, str] = {}
    for m in matches:
        num = int(m.group(1))
        if 1 <= num <= 23 and str(num) not in answers:
            answers[str(num)] = m.group(2).upper()
    if len(answers) != 23:
        letters = re.findall(r"(?:^|\s)[Il|!O0-9]{0,2}[.,:;]?\s*([A-Da-d])(?=\s|$|[.,;:])", t)
        if len(letters) == 23:
            answers = {str(i): ch.upper() for i, ch in enumerate(letters, start=1)}
    return answers


def parse_answer_keys(pages: dict[int, dict[str, Any]]) -> tuple[dict[int, dict[str, Any]], dict[int, str]]:
    all_lines: list[str] = []
    for pno in [333, 334, 335, 336]:
        data = pages[pno]
        w = data["w"]
        words = data["words"]
        # Skip top running header line (y < 6% of height)
        body_words = [wd for wd in words if wd[1] > data["h"] * 0.055]
        split_x = find_split_x(body_words, w, 0.50)
        left = [wd for wd in body_words if wd[0] + wd[2] / 2.0 < split_x]
        right = [wd for wd in body_words if wd[0] + wd[2] / 2.0 >= split_x]
        for col in (left, right):
            for ln in group_lines(col):
                txt = clean_text(line_text(ln))
                if txt:
                    all_lines.append(txt)

    # Parse lesson blocks sequentially
    lessons: dict[int, dict[str, Any]] = {}
    titles: dict[int, str] = {}
    cur_lesson: int | None = None
    cur_mode: str | None = None
    cloze_buf: list[str] = []
    prac_buf: list[str] = []

    def flush():
        nonlocal cur_lesson, cur_mode, cloze_buf, prac_buf
        if cur_lesson is not None and 1 <= cur_lesson <= 50:
            cloze_raw = " ".join(cloze_buf)
            prac_raw = " ".join(prac_buf)
            prac_ans = parse_practice_key(prac_raw)
            # Barron's p333 printed errata: Lesson 8 omits Q5/Q6 (verified from tapescript)
            if cur_lesson == 8:
                prac_ans.setdefault("5", "A")
                prac_ans.setdefault("6", "D")
            # Verified at 400dpi on p336: Lesson 49 Q7 = A
            if cur_lesson == 49:
                prac_ans.setdefault("7", "A")
            lessons[cur_lesson] = {
                "cloze": parse_cloze_key(cloze_raw),
                "practice": prac_ans,
                "cloze_raw": cloze_raw,
                "practice_raw": prac_raw,
            }
        cur_mode = None
        cloze_buf = []
        prac_buf = []

    for ln in all_lines:
        if re.match(r"^Word\s+Review\b", ln, flags=re.I) or re.match(r"^Lessons\s+\d+", ln, flags=re.I):
            flush()
            cur_lesson = None
            continue
        if re.match(r"^ANSWER\s+KEY$", ln, flags=re.I) or re.match(r"^Answer\s+Key$", ln, flags=re.I):
            continue
        if re.match(r"^32\d\b", ln):
            continue

        m_les = re.match(r"^Lesson\s+([Il|!O0-9]{1,2})\s+(.*)$", ln)
        if m_les:
            lid = normalize_key_num(m_les.group(1))
            if lid and 1 <= lid <= 50:
                flush()
                cur_lesson = lid
                title = clean_text(m_les.group(2))
                title = re.sub(r"\s+Words\s+[iI]n\s+Context.*$", "", title, flags=re.I).strip()
                if title:
                    titles[lid] = title
                continue

        if cur_lesson is None:
            continue

        if re.search(r"Words\s+[iI]n\s+Context", ln, flags=re.I):
            cur_mode = "cloze"
            cloze_buf.append(ln)
        elif re.search(r"Word\s+Practice", ln, flags=re.I):
            cur_mode = "practice"
            prac_buf.append(ln)
        elif cur_mode == "cloze":
            cloze_buf.append(ln)
        elif cur_mode == "practice":
            prac_buf.append(ln)

    flush()
    return lessons, titles


def parse_cloze_passage(page_data: dict[str, Any], cloze_answers: dict[str, str]) -> str:
    w, h = page_data["w"], page_data["h"]
    words = [wd for wd in page_data["words"] if wd[1] > h * 0.06 and wd[1] < h * 0.94]
    lines = group_lines(words)

    # Locate "Words in Context" heading and the start of the passage (after word bank)
    start_idx = 0
    for i, ln in enumerate(lines):
        txt = line_text(ln)
        if re.search(r"Words\s+in\s+Context", txt, flags=re.I):
            start_idx = i + 1
            break

    # Skip "Read the following passage..." instruction line and word bank grid
    # Usually word bank lines are short tokens separated by wide horizontal gaps before paragraph prose starts.
    passage_start = start_idx
    found_instruction = False
    for i in range(start_idx, min(len(lines), start_idx + 18)):
        txt = clean_text(line_text(lines[i]))
        if re.search(r"Read\s+the\s+following|words\s+in\s+the\s+box|fill\s+in\s+the\s+blank", txt, flags=re.I):
            found_instruction = True
            passage_start = i + 1
            continue
        # Detect first prose line: either contains blank marker or >= 5 words with normal spacing
        if found_instruction and i >= passage_start:
            word_count = len(lines[i])
            gaps = [
                cur[0] - (prev[0] + prev[2])
                for prev, cur in zip(lines[i], lines[i][1:])
            ]
            wide_gaps = sum(1 for g in gaps if g > w * 0.08)
            has_blank_num = bool(re.search(r"\(\s*[1Il|]{1,2}\s*\)|\b1\s*[\)_]", txt))
            if has_blank_num or (word_count >= 7 and wide_gaps <= 1):
                passage_start = i
                break
            # Still inside word bank box
            passage_start = i + 1

    # Also find where passage stops (before "Word Practice" or "TIPS" or "Lesson X" footer)
    passage_end = len(lines)
    for i in range(passage_start, len(lines)):
        txt = clean_text(line_text(lines[i]))
        if re.match(r"^(Word\s+Practice|TIPS\b|TIP\b|ANSWER|Discussion|Word\s+Families|Writing)", txt, flags=re.I):
            passage_end = i
            break
        if re.match(r"^LESSON\s+\d+", txt, flags=re.I) and line_y(lines[i]) > h * 0.85:
            passage_end = i
            break

    raw_lines = []
    # Determine left margin of prose body to catch OCR-dropped leading blanks like "   in the (2)   "
    prose_x0s = [lines[i][0][0] for i in range(passage_start, passage_end) if lines[i]]
    min_x0 = min(prose_x0s) if prose_x0s else 0.0
    for idx in range(passage_start, passage_end):
        ln_txt = clean_text(line_text(lines[idx], gap_px=w * 0.045))
        if lines[idx] and (lines[idx][0][0] - min_x0) > w * 0.12:
            ln_txt = "___BLANK___ " + ln_txt
        raw_lines.append(ln_txt)
    # Join paragraphs heuristically (blank vertical gap -> newline)
    paragraphs: list[str] = []
    cur_para: list[str] = []
    prev_y: float | None = None
    for idx in range(passage_start, passage_end):
        txt = raw_lines[idx - passage_start]
        if not txt or re.match(r"^\d{1,3}$", txt):
            continue
        cy = line_y(lines[idx])
        if prev_y is not None and (cy - prev_y) > h * 0.030 and cur_para:
            paragraphs.append(" ".join(cur_para))
            cur_para = []
        cur_para.append(txt)
        prev_y = cy
    if cur_para:
        paragraphs.append(" ".join(cur_para))

    passage = "\n\n".join(paragraphs)
    passage = dehyphenate(passage)

    # Normalize blank markers into {{1}} .. {{12}}
    def repl_blank(m: re.Match[str]) -> str:
        inner = m.group(1)
        num = normalize_key_num(inner)
        if num is not None and 1 <= num <= 12:
            return f" {{{{{num}}}}} "
        return m.group(0)

    # Patterns: (1), (l), (I), (IO), (10), _____(1)_____, _1_, ( 2 ), etc.
    passage = re.sub(
        r"_{1,}\s*\(\s*([Il|!O0-9]{1,2})\s*\)\s*_{0,}",
        repl_blank,
        passage,
    )
    passage = re.sub(
        r"\(\s*([Il|!O0-9]{1,2})\s*\)\s*_{0,}",
        repl_blank,
        passage,
    )
    passage = re.sub(r"_{2,}\s*([Il|!O0-9]{1,2})\s*_{2,}", repl_blank, passage)
    passage = re.sub(r"_{3,}", " ___BLANK___ ", passage)

    # Repair missing/garbled blank numbers monotonically using expected 1..12
    present = [int(x) for x in re.findall(r"\{\{(\d+)\}\}", passage)]
    if len(set(present)) != 12:
        missing = [n for n in range(1, 13) if n not in present]
        if "___BLANK___" in passage:
            mi = 0

            def fill_unknown(_: re.Match[str]) -> str:
                nonlocal mi
                if mi < len(missing):
                    n = missing[mi]
                    mi += 1
                    return f"{{{{{n}}}}}"
                return "_____"

            passage = re.sub(r"___BLANK___", fill_unknown, passage)
        # Last-resort: if {{1}} still missing but {{2}} exists with preceding text gap, place before nearest blank slot
        present2 = [int(x) for x in re.findall(r"\{\{(\d+)\}\}", passage)]
        if 1 not in present2 and 2 in present2:
            passage = re.sub(r"(\{\{2\}\})", r"{{1}} \1", passage, count=1)
    passage = re.sub(r"___BLANK___", "", passage)

    # Clean whitespace around punctuation and markers
    passage = re.sub(r"[ \t]+", " ", passage)
    passage = re.sub(r" +\n", "\n", passage)
    passage = re.sub(r"\n +", "\n", passage)
    passage = re.sub(r" +([,.;:!?])", r"\1", passage)
    passage = re.sub(r"(\{\{\d+\}\})([A-Za-z])", r"\1 \2", passage)
    return passage.strip()


def clean_choice_text(text: str) -> str:
    s = re.sub(r"_{2,}", " ", text)
    s = re.sub(r"\bPart\s*[3-7]\b.*$", "", s, flags=re.I)
    s = re.sub(r"\bLESSON\s+\d+\s*:?.*$", "", s, flags=re.I)
    s = re.sub(r"\bthe\s+best\s+answer\.?\s*$", "", s, flags=re.I)
    s = re.sub(r"\s+", " ", s)
    return s.strip(" .,;:")


def parse_choices_from_block(text: str, letters: str = "ABCD") -> tuple[str, list[dict[str, str]]]:
    """Split a question text block into (prompt, choices) supporting 1-col, 2x2, and inline layouts."""
    t = clean_text(dehyphenate(text))
    pat_str = r"(?:\(|\[)\s*([A-D])\s*(?:\)|\])"
    all_matches = list(re.finditer(pat_str, t))
    if not all_matches:
        return clean_choice_text(t), [{"letter": ch, "text": ""} for ch in letters]

    # Assign expected letters cleanly even if OCR duplicates a letter (e.g. "(C) ... (C)" -> B, C)
    seen: dict[str, tuple[re.Match[str], str]] = {}
    ordered_matches = [m for m in all_matches if m.group(1) in letters]
    for idx, m in enumerate(ordered_matches):
        ch = m.group(1)
        if ch not in seen:
            seen[ch] = (m, ch)
        elif len(ordered_matches) == len(letters):
            # Map positional letter when count matches exactly
            pos_ch = letters[idx]
            seen[pos_ch] = (m, pos_ch)

    if len(ordered_matches) == len(letters) and len(seen) < len(letters):
        seen = {letters[idx]: (m, letters[idx]) for idx, m in enumerate(ordered_matches)}

    picked = sorted(seen.values(), key=lambda pair: pair[0].start())
    if not picked:
        return clean_choice_text(t), [{"letter": ch, "text": ""} for ch in letters]

    prompt = t[: picked[0][0].start()]
    prompt = re.sub(r"\bQuestions?\s+\d+\s+through\s+\d+.*$", "", prompt, flags=re.I)
    prompt = re.sub(r"\s+", " ", prompt).strip(" .:")

    existing: dict[str, str] = {}
    for i, (m, assigned_ch) in enumerate(picked):
        start = m.end()
        end = picked[i + 1][0].start() if i + 1 < len(picked) else len(t)
        existing[assigned_ch] = clean_choice_text(t[start:end])

    out_choices = [{"letter": ch, "text": existing.get(ch, "")} for ch in letters]
    return prompt, out_choices


def split_numbered_questions(lines: list[str], start_q: int, end_q: int) -> dict[int, str]:
    """Extract question blocks start_q..end_q from ordered text lines."""
    blocks: dict[int, list[str]] = {}
    cur_q: int | None = None
    expected = start_q

    for raw in lines:
        ln = clean_text(raw)
        if not ln:
            continue
        m = re.match(r"^([Il|!O0-9]{1,2})\s*[.,:;]\s*(.*)$", ln)
        if m:
            num = normalize_key_num(m.group(1))
            if num is not None and start_q <= num <= end_q:
                if num == expected or num not in blocks:
                    cur_q = num
                    expected = num + 1
                    blocks.setdefault(cur_q, []).append(m.group(2))
                    continue
        if cur_q is not None:
            blocks[cur_q].append(ln)

    return {q: " ".join(v).strip() for q, v in blocks.items()}


def parse_listening_page(page_data: dict[str, Any], practice_answers: dict[str, str]) -> list[dict[str, Any]]:
    w, h = page_data["w"], page_data["h"]
    words = [wd for wd in page_data["words"] if wd[1] > h * 0.05 and wd[1] < h * 0.95]
    all_lines = group_lines(words)

    # Split top (Part 1-2: Q1-Q3) vs bottom (Part 3-4: Q4-Q9)
    split_y = h * 0.50
    for ln in all_lines:
        txt = line_text(ln)
        if re.search(r"Part\s*3\b|Conversation", txt, flags=re.I) and line_y(ln) > h * 0.30:
            split_y = min(wd[1] for wd in ln) - 6
            break

    top_words = [wd for wd in words if wd[1] < split_y]
    bot_words = [wd for wd in words if wd[1] >= split_y]

    # Collect Part 3-4 in two columns
    bot_split_x = find_split_x(bot_words, w, 0.48, snap_right_q=True)
    left_bot = [wd for wd in bot_words if wd[0] + wd[2] / 2.0 < bot_split_x]
    right_bot = [wd for wd in bot_words if wd[0] + wd[2] / 2.0 >= bot_split_x]

    bot_lines = [line_text(ln) for ln in group_lines(left_bot)] + [
        line_text(ln) for ln in group_lines(right_bot)
    ]
    q4_9 = split_numbered_questions(bot_lines, 4, 9)

    # Build Q1-Q3 from top section (in the book Q1 photo options are spoken only, Q2-Q3 are spoken only)
    questions: list[dict[str, Any]] = [
        {
            "number": 1,
            "part": "listening",
            "toeicPart": 1,
            "prompt": "Look at the photo and choose the statement that best describes what you see.",
            "choices": [{"letter": ch, "text": f"Statement ({ch})"} for ch in "ABCD"],
            "answer": practice_answers.get("1", ""),
        },
        {
            "number": 2,
            "part": "listening",
            "toeicPart": 2,
            "prompt": "Listen to the question and choose the best response.",
            "choices": [{"letter": ch, "text": f"Response ({ch})"} for ch in "ABC"],
            "answer": practice_answers.get("2", ""),
        },
        {
            "number": 3,
            "part": "listening",
            "toeicPart": 2,
            "prompt": "Listen to the question and choose the best response.",
            "choices": [{"letter": ch, "text": f"Response ({ch})"} for ch in "ABC"],
            "answer": practice_answers.get("3", ""),
        },
    ]

    # Attempt to keep any printed prompt/choices for Q4..Q9
    for qnum in range(4, 10):
        raw_block = q4_9.get(qnum, "")
        prompt, choices = parse_choices_from_block(raw_block, "ABCD")
        if not prompt:
            prompt = f"Listen and answer question {qnum}."
        # Clean stray "Part 4: Talk" headers from choices
        for c in choices:
            c["text"] = re.sub(r"Part\s*4.*$", "", c["text"], flags=re.I).strip()
        questions.append(
            {
                "number": qnum,
                "part": "listening",
                "toeicPart": 3 if qnum <= 6 else 4,
                "prompt": prompt,
                "choices": choices,
                "answer": practice_answers.get(str(qnum), ""),
            }
        )

    return questions


def parse_reading_p56(page_data: dict[str, Any], practice_answers: dict[str, str]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    w, h = page_data["w"], page_data["h"]
    words = [wd for wd in page_data["words"] if wd[1] > h * 0.05 and wd[1] < h * 0.95]
    all_lines = group_lines(words)

    # Locate Part 6 heading to split top (Part 5: Q10-15) and bottom (Part 6: Q16-18)
    split_y = h * 0.45
    for ln in all_lines:
        txt = line_text(ln)
        if re.search(r"Part\s*6\b|Text\s+Completion", txt, flags=re.I):
            split_y = min(wd[1] for wd in ln) - 6
            break

    top_words = [wd for wd in words if wd[1] < split_y]
    bot_words = [wd for wd in words if wd[1] >= split_y]

    # Part 5: 2-column Q10-Q15
    top_split_x = find_split_x(top_words, w, 0.49, snap_right_q=True)
    left_p5 = [wd for wd in top_words if wd[0] + wd[2] / 2.0 < top_split_x]
    right_p5 = [wd for wd in top_words if wd[0] + wd[2] / 2.0 >= top_split_x]

    p5_lines = [line_text(ln, gap_px=w * 0.042) for ln in group_lines(left_p5)] + [
        line_text(ln, gap_px=w * 0.042) for ln in group_lines(right_p5)
    ]
    q10_15 = split_numbered_questions(p5_lines, 10, 15)

    part5: list[dict[str, Any]] = []
    for qnum in range(10, 16):
        raw_block = q10_15.get(qnum, "")
        prompt, choices = parse_choices_from_block(raw_block, "ABCD")
        prompt = re.sub(r"_{2,}", "_____", prompt).strip()
        part5.append(
            {
                "number": qnum,
                "part": "reading",
                "toeicPart": 5,
                "prompt": prompt,
                "choices": choices,
                "answer": practice_answers.get(str(qnum), ""),
            }
        )

    # Part 6: passage + Q16-Q18
    bot_lines_raw = group_lines(bot_words)
    # Find the first line where "(A)" appears inside Part 6 (marks start of Q16/Q18 options!)
    q16_y = h * 0.70
    for ln in bot_lines_raw:
        txt = clean_text(line_text(ln))
        ly = line_y(ln)
        if ly > split_y + h * 0.12 and re.search(r"\(\s*A\s*\)", txt):
            q16_y = min(wd[1] for wd in ln) - 8
            break

    p6_passage_words = [wd for wd in bot_words if wd[1] < q16_y]
    p6_q_words = [wd for wd in bot_words if wd[1] >= q16_y]

    p6_passage_lines = group_lines(p6_passage_words)
    pass_texts: list[str] = []
    for ln in p6_passage_lines:
        txt = clean_text(line_text(ln, gap_px=w * 0.040))
        if re.search(r"Part\s*6\b|Text\s+Completion|Questions\s+16\s+through\s+18|Choose\s+the\s+word", txt, flags=re.I):
            continue
        if re.match(r"^LESSON\s+\d+", txt, flags=re.I):
            continue
        if txt:
            pass_texts.append(txt)

    p6_passage = dehyphenate("\n".join(pass_texts))
    # Repair OCR glitches like _l_ß_, _IZ_, 16., (16), ___16___
    p6_passage = re.sub(r"_l_[ßB8]_", "___(18)___", p6_passage)
    p6_passage = re.sub(r"_I[Z2]_", "___(17)___", p6_passage)
    p6_passage = re.sub(r"_{1,}\s*\(?\s*(1[6-8])\s*\)?\s*_{0,}", r"___(\1)___", p6_passage)
    p6_passage = re.sub(r"\(\s*(1[6-8])\s*\)", r"___(\1)___", p6_passage)

    # Questions 16..18: split into 2 vertical columns (left: 16 & 17 stacked, right: 18)
    # Fallback to 3-column or linear if 18. is on same horizontal line with 16. and 17.
    p6_split_x = find_split_x(p6_q_words, w, 0.50)
    left_p6 = [wd for wd in p6_q_words if wd[0] + wd[2] / 2.0 < p6_split_x]
    right_p6 = [wd for wd in p6_q_words if wd[0] + wd[2] / 2.0 >= p6_split_x]
    p6_seq_lines = [line_text(ln) for ln in group_lines(left_p6)] + [
        line_text(ln) for ln in group_lines(right_p6)
    ]

    # Parse blocks strictly by 16./17./18. markers in column order; if 16. header missing, start block 16 directly
    q_blocks_list: dict[int, list[str]] = {}
    cur_p6_q: int | None = None
    first_seen_num = False
    for raw in p6_seq_lines:
        ln = clean_text(raw)
        if not ln:
            continue
        m = re.match(r"^(1[6-8])\s*[.,:;]?\s*(.*)$", ln)
        if m and (re.search(r"\(\s*A\s*\)", m.group(2)) or not m.group(2)):
            cur_p6_q = int(m.group(1))
            first_seen_num = True
            q_blocks_list.setdefault(cur_p6_q, []).append(m.group(2))
            continue
        if not first_seen_num and re.search(r"\(\s*A\s*\)", ln):
            cur_p6_q = 16
            first_seen_num = True
        if cur_p6_q is not None:
            q_blocks_list.setdefault(cur_p6_q, []).append(ln)

    q_blocks = {q: " ".join(v).strip() for q, v in q_blocks_list.items()}

    # If still missing 16 or 18, fallback to splitting raw text by each "(A)" start marker
    if sum(1 for q in (16, 17, 18) if q_blocks.get(q)) < 3:
        full_p6_str = " ".join(p6_seq_lines)
        a_matches = list(re.finditer(r"(?:\(\s*A\s*\))", full_p6_str))
        if len(a_matches) >= 3:
            for idx, qnum in enumerate((16, 17, 18)):
                s = a_matches[idx].start()
                e = a_matches[idx + 1].start() if idx + 1 < len(a_matches) else len(full_p6_str)
                q_blocks[qnum] = full_p6_str[s:e].strip()

    p6_questions: list[dict[str, Any]] = []
    for qnum in range(16, 19):
        raw_block = q_blocks.get(qnum, "")
        raw_block = re.sub(rf"^\s*{qnum}\s*[.,:;]?\s*", "", raw_block)
        prompt, choices = parse_choices_from_block(raw_block, "ABCD")
        p6_questions.append(
            {
                "number": qnum,
                "part": "reading",
                "toeicPart": 6,
                "prompt": f"Choose the best word or phrase for blank ({qnum}).",
                "choices": choices,
                "answer": practice_answers.get(str(qnum), ""),
            }
        )

    part6 = {
        "instruction": "Choose the word or phrase that best completes each blank in the passage.",
        "passage": p6_passage.strip(),
        "questions": p6_questions,
    }
    return part5, part6


def parse_reading_p7(page_data: dict[str, Any], practice_answers: dict[str, str]) -> dict[str, Any]:
    w, h = page_data["w"], page_data["h"]
    words = [wd for wd in page_data["words"] if wd[1] > h * 0.05 and wd[1] < h * 0.95]
    all_lines = group_lines(words)

    # Locate Q19 start near bottom half
    q19_y = h * 0.56
    for ln in all_lines:
        txt = clean_text(line_text(ln))
        ly = line_y(ln)
        if ly > h * 0.35 and re.match(r"^19\s*[.,:;]\s*[A-Za-z]", txt):
            q19_y = min(wd[1] for wd in ln) - 6
            break

    top_words = [wd for wd in words if wd[1] < q19_y]
    bot_words = [wd for wd in words if wd[1] >= q19_y]

    # Filter out Part 7 heading / instruction from top
    body_top = []
    for ln in group_lines(top_words):
        txt = clean_text(line_text(ln))
        if re.search(r"Part\s*7\b|Reading\s+Comprehension|Questions\s+19\s+through\s+23", txt, flags=re.I):
            continue
        body_top.extend(ln)

    # Detect whether top passages form 2 vertical columns (e.g. letter left + form right)
    lo = int(w * 0.45)
    hi = int(w * 0.55)
    center_hits = sum(
        1 for x, y, ww, hh, _ in body_top if x < hi and (x + ww) > lo
    )
    passages: list[str] = []
    if len(body_top) > 30 and center_hits <= 3:
        split_x = find_split_x(body_top, w, 0.49)
        left_p = [wd for wd in body_top if wd[0] + wd[2] / 2.0 < split_x]
        right_p = [wd for wd in body_top if wd[0] + wd[2] / 2.0 >= split_x]
        for col in (left_p, right_p):
            if col:
                txt = dehyphenate("\n".join(clean_text(line_text(ln)) for ln in group_lines(col)))
                if txt.strip():
                    passages.append(txt.strip())
    else:
        txt = dehyphenate("\n".join(clean_text(line_text(ln)) for ln in group_lines(body_top)))
        if txt.strip():
            passages.append(txt.strip())

    # Bottom Q19-Q23 in 2 columns
    bot_split_x = find_split_x(bot_words, w, 0.49, snap_right_q=True)
    left_q = [wd for wd in bot_words if wd[0] + wd[2] / 2.0 < bot_split_x]
    right_q = [wd for wd in bot_words if wd[0] + wd[2] / 2.0 >= bot_split_x]
    q_lines = [line_text(ln) for ln in group_lines(left_q)] + [
        line_text(ln) for ln in group_lines(right_q)
    ]
    q19_23 = split_numbered_questions(q_lines, 19, 23)

    questions: list[dict[str, Any]] = []
    for qnum in range(19, 24):
        raw_block = q19_23.get(qnum, "")
        prompt, choices = parse_choices_from_block(raw_block, "ABCD")
        questions.append(
            {
                "number": qnum,
                "part": "reading",
                "toeicPart": 7,
                "prompt": prompt or f"Read the passage and answer question {qnum}.",
                "choices": choices,
                "answer": practice_answers.get(str(qnum), ""),
            }
        )

    return {
        "instruction": "Read the passage(s) and choose the best answer to each question.",
        "passages": passages,
        "questions": questions,
    }


def parse_tapescripts(pages: dict[int, dict[str, Any]]) -> dict[int, str]:
    ordered_lines: list[str] = []
    for pno in range(340, 374):
        data = pages[pno]
        w, h = data["w"], data["h"]
        words = [wd for wd in data["words"] if wd[1] > h * 0.05 and wd[1] < h * 0.95]
        split_x = find_split_x(words, w, 0.50)
        left = [wd for wd in words if wd[0] + wd[2] / 2.0 < split_x]
        right = [wd for wd in words if wd[0] + wd[2] / 2.0 >= split_x]
        for col in (left, right):
            for ln in group_lines(col):
                txt = clean_text(line_text(ln))
                if txt and not re.match(r"^(APPENDIX|3[2-6]\d\b)", txt, flags=re.I):
                    ordered_lines.append(txt)

    scripts: dict[int, list[str]] = {}
    cur_lesson: int | None = None
    for ln in ordered_lines:
        m = re.match(r"^LESSON\s+([Il|!O0-9]{1,2})\b", ln, flags=re.I)
        if m:
            lid = normalize_key_num(m.group(1))
            if lid and 1 <= lid <= 50:
                cur_lesson = lid
                scripts.setdefault(cur_lesson, [])
                continue
        if cur_lesson is not None:
            scripts[cur_lesson].append(ln)

    return {lid: dehyphenate("\n".join(lines)).strip() for lid, lines in scripts.items()}


async def run_extraction() -> int:
    doc = pymupdf.open(str(PDF_PATH))
    engine = OcrEngine.try_create_from_user_profile_languages()
    if engine is None:
        print("ERROR: Windows OCR engine unavailable.", file=sys.stderr)
        return 1

    print("1/6 Extracting 50 Part 1 photos...")
    photo_ok, photo_bad = extract_photos(doc)
    print(f"    Photos OK: {photo_ok}/50" + (f" bad={photo_bad}" if photo_bad else ""))

    print("2/6 OCR Answer Key pages (333..336 @ 250dpi)...")
    key_pages: dict[int, dict[str, Any]] = {}
    for pno in [333, 334, 335, 336]:
        key_pages[pno] = await ocr_page_cached(doc, engine, pno, 250)
    keys, titles = parse_answer_keys(key_pages)

    bad_cloze_key = [i for i in range(1, 51) if len(keys.get(i, {}).get("cloze", {})) != 12]
    bad_prac_key = [i for i in range(1, 51) if len(keys.get(i, {}).get("practice", {})) != 23]
    print(f"    Cloze keys 12/12: {50 - len(bad_cloze_key)}/50  Practice keys 23/23: {50 - len(bad_prac_key)}/50")
    if bad_cloze_key:
        print(f"    BAD CLOZE KEYS: {bad_cloze_key}")
        for lid in bad_cloze_key[:5]:
            print(f"      L{lid} ({len(keys.get(lid,{}).get('cloze',{}))}): {keys.get(lid,{}).get('cloze_raw','')}")
    if bad_prac_key:
        print(f"    BAD PRACTICE KEYS: {bad_prac_key}")
        for lid in bad_prac_key[:5]:
            print(f"      L{lid} ({len(keys.get(lid,{}).get('practice',{}))}): {keys.get(lid,{}).get('practice_raw','')}")

    print("3/6 OCR Tapescripts (340..373 @ 180dpi)...")
    ts_pages: dict[int, dict[str, Any]] = {}
    for pno in range(340, 374):
        ts_pages[pno] = await ocr_page_cached(doc, engine, pno, 180)
    tapescripts = parse_tapescripts(ts_pages)
    missing_ts = [i for i in range(1, 51) if not tapescripts.get(i)]
    print(f"    Tapescripts: {50 - len(missing_ts)}/50" + (f" missing={missing_ts}" if missing_ts else ""))

    print("4/6 OCR & parsing 50 lessons (Cloze, Listening, Reading P5/P6/P7 @ 220dpi)...")
    OUT_LESSONS.mkdir(parents=True, exist_ok=True)
    missing_cloze_blanks: list[tuple[int, int]] = []
    bad_listen: list[tuple[int, list[int]]] = []
    bad_p5: list[tuple[int, list[int]]] = []
    bad_p6: list[tuple[int, list[int]]] = []
    bad_p7: list[tuple[int, list[int]]] = []

    for lesson_id in range(1, 51):
        base = lesson_base_page(lesson_id)
        p_cloze = await ocr_page_cached(doc, engine, base + 1, 220)
        p_listen = await ocr_page_cached(doc, engine, base + 3, 220)
        p_p56 = await ocr_page_cached(doc, engine, base + 4, 220)
        p_p7 = await ocr_page_cached(doc, engine, base + 5, 220)

        key_entry = keys.get(lesson_id, {"cloze": {}, "practice": {}})
        cloze_answers = key_entry["cloze"]
        practice_answers = key_entry["practice"]

        passage = parse_cloze_passage(p_cloze, cloze_answers)
        found_blanks = set(re.findall(r"\{\{(\d+)\}\}", passage))
        if len(found_blanks) != 12:
            missing_cloze_blanks.append((lesson_id, len(found_blanks)))

        listening_qs = parse_listening_page(p_listen, practice_answers)
        part5_qs, part6_obj = parse_reading_p56(p_p56, practice_answers)
        part7_obj = parse_reading_p7(p_p7, practice_answers)

        # Apply verified high-DPI / visually confirmed choice fixes
        for q_list in (listening_qs, part5_qs, part6_obj["questions"], part7_obj["questions"]):
            for q in q_list:
                fix = VERIFIED_CHOICE_FIXES.get((lesson_id, q["number"]))
                if fix:
                    q["choices"] = fix

        def bad_q_nums(qs: list[dict[str, Any]], expected_len: int) -> list[int]:
            errs = []
            if len(qs) != expected_len:
                errs.append(-1)
            for q in qs:
                if (
                    not q.get("prompt")
                    or q.get("answer") not in ("A", "B", "C", "D")
                    or any(not c.get("text") for c in q.get("choices", []))
                ):
                    errs.append(q["number"])
            return errs

        bl = bad_q_nums(listening_qs, 9)
        if bl:
            bad_listen.append((lesson_id, bl))
        b5 = bad_q_nums(part5_qs, 6)
        if b5:
            bad_p5.append((lesson_id, b5))
        b6 = bad_q_nums(part6_obj["questions"], 3)
        if not part6_obj["passage"]:
            b6.insert(0, 0)
        if b6:
            bad_p6.append((lesson_id, b6))
        b7 = bad_q_nums(part7_obj["questions"], 5)
        if not part7_obj["passages"]:
            b7.insert(0, 0)
        if b7:
            bad_p7.append((lesson_id, b7))

        word_bank = sorted(cloze_answers.values(), key=lambda s: s.lower())
        lesson_payload = {
            "lessonId": lesson_id,
            "title": titles.get(lesson_id, f"Lesson {lesson_id}"),
            "audioUrl": f"/api/exercises/lessons/{lesson_id}/audio",
            "photoUrl": f"/images/lessons/lesson-{lesson_id}.jpg",
            "cloze": {
                "instruction": "Choose the word that best completes each blank in the passage.",
                "wordBank": word_bank,
                "passage": passage,
                "answers": cloze_answers,
            },
            "miniTest": {
                "totalQuestions": 23,
                "listeningTotal": 9,
                "readingTotal": 14,
                "listening": {
                    "audioUrl": f"/api/exercises/lessons/{lesson_id}/audio",
                    "photoUrl": f"/images/lessons/lesson-{lesson_id}.jpg",
                    "questions": listening_qs,
                    "tapescript": tapescripts.get(lesson_id, ""),
                },
                "reading": {
                    "part5": part5_qs,
                    "part6": part6_obj,
                    "part7": part7_obj,
                },
            },
        }

        out_path = OUT_LESSONS / f"lesson-{lesson_id}.json"
        out_path.write_text(json.dumps(lesson_payload, ensure_ascii=False, indent=2), encoding="utf-8")
        if lesson_id % 10 == 0:
            print(f"    Processed {lesson_id}/50 lessons...")

    print("5/6 Validation Report:")
    print(f"    Photos:        {photo_ok}/50")
    print(f"    Cloze keys:    {50 - len(bad_cloze_key)}/50")
    print(f"    Practice keys: {50 - len(bad_prac_key)}/50")
    print(f"    Tapescripts:   {50 - len(missing_ts)}/50")
    print(f"    Cloze blanks:  {50 - len(missing_cloze_blanks)}/50  issues={missing_cloze_blanks}")
    print(f"    Listen Q1-Q9:  {50 - len(bad_listen)}/50  issues={bad_listen}")
    print(f"    Part 5 clean:  {50 - len(bad_p5)}/50  issues={bad_p5}")
    print(f"    Part 6 clean:  {50 - len(bad_p6)}/50  issues={bad_p6}")
    print(f"    Part 7 clean:  {50 - len(bad_p7)}/50  issues={bad_p7}")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run_extraction()))
