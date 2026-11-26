"""Medical report text extraction (PDF text layer / OCR) and lab-parameter parsing.

Pipeline: upload -> text extraction -> text processing -> structured table -> user verification.
"""

from __future__ import annotations

import io
import re
import shutil

import pandas as pd

# Canonical test name -> (aliases, default unit, typical adult reference low, high, diet-awareness note)
# Typical ranges are only a fallback when the report itself does not print a range; labs differ.
KNOWN_TESTS: dict[str, dict] = {
    "Fasting Blood Glucose": {
        "aliases": ["fasting blood sugar", "fasting glucose", "fbs", "glucose fasting", "fasting plasma glucose", "blood sugar fasting", "fbg"],
        "unit": "mg/dL", "low": 70, "high": 100,
        "note": "Glucose readings relate closely to carbohydrate quantity and type. Higher-fibre, lower-GI foods are commonly discussed for steadier readings.",
    },
    "Post-prandial Glucose": {
        "aliases": ["post prandial", "postprandial", "ppbs", "pp blood sugar", "glucose pp", "glucose post prandial", "2 hr glucose"],
        "unit": "mg/dL", "low": 70, "high": 140,
        "note": "Reflects the response to a meal. Logging meals next to readings in Glucose Monitoring can show patterns.",
    },
    "Random Blood Glucose": {
        "aliases": ["random blood sugar", "rbs", "random glucose", "glucose random"],
        "unit": "mg/dL", "low": 70, "high": 140, "note": "",
    },
    "HbA1c": {
        "aliases": ["hba1c", "hbalc", "hbaic", "hb a1c", "glycated haemoglobin", "glycated hemoglobin", "glycosylated hemoglobin", "a1c"],
        "unit": "%", "low": 4.0, "high": 5.6,
        "note": "Reflects average glucose over roughly the past 3 months.",
    },
    "Total Cholesterol": {
        "aliases": ["total cholesterol", "cholesterol total", "serum cholesterol", "cholesterol"],
        "unit": "mg/dL", "low": None, "high": 200,
        "note": "Soluble fibre (oats, pulses), nuts and fewer fried / processed foods are commonly linked with healthier lipid profiles.",
    },
    "LDL Cholesterol": {
        "aliases": ["ldl cholesterol", "ldl-c", "ldl", "low density lipoprotein"],
        "unit": "mg/dL", "low": None, "high": 100,
        "note": "Saturated and trans fats tend to raise LDL; soluble fibre tends to lower it.",
    },
    "HDL Cholesterol": {
        "aliases": ["hdl cholesterol", "hdl-c", "hdl", "high density lipoprotein"],
        "unit": "mg/dL", "low": 40, "high": None,
        "note": "Physical activity and unsaturated fats (nuts, seeds, olive oil) are associated with HDL.",
    },
    "Triglycerides": {
        "aliases": ["triglycerides", "triglyceride", "tg", "serum triglycerides"],
        "unit": "mg/dL", "low": None, "high": 150,
        "note": "Often sensitive to refined carbohydrates, sugary drinks and alcohol.",
    },
    "Hemoglobin": {
        "aliases": ["haemoglobin", "hemoglobin", "hb", "hgb"],
        "unit": "g/dL", "low": 12.0, "high": 17.5,
        "note": "Iron-rich foods (greens, pulses, meat) with vitamin-C sources help iron absorption.",
    },
    "Vitamin D (25-OH)": {
        "aliases": ["vitamin d", "25-oh vitamin d", "25 hydroxy vitamin d", "vit d", "25(oh)d"],
        "unit": "ng/mL", "low": 30, "high": 100,
        "note": "Sunlight is the main source; dietary sources include eggs, fatty fish and fortified foods.",
    },
    "Vitamin B12": {
        "aliases": ["vitamin b12", "vit b12", "b12", "cobalamin", "cyanocobalamin"],
        "unit": "pg/mL", "low": 200, "high": 900,
        "note": "Found mainly in animal foods (dairy, eggs, meat, fish); vegans often rely on fortified foods or supplements.",
    },
    "Serum Iron": {
        "aliases": ["serum iron", "iron"],
        "unit": "µg/dL", "low": 60, "high": 170, "note": "",
    },
    "Ferritin": {
        "aliases": ["ferritin", "serum ferritin"],
        "unit": "ng/mL", "low": 15, "high": 200, "note": "Reflects the body's iron stores.",
    },
    "TSH": {
        "aliases": ["tsh", "thyroid stimulating hormone"],
        "unit": "µIU/mL", "low": 0.4, "high": 4.0, "note": "",
    },
    "Creatinine": {
        "aliases": ["serum creatinine", "creatinine"],
        "unit": "mg/dL", "low": 0.6, "high": 1.3, "note": "",
    },
    "Uric Acid": {
        "aliases": ["uric acid", "serum uric acid"],
        "unit": "mg/dL", "low": 3.4, "high": 7.0,
        "note": "Often discussed alongside intake of red meat, organ meats, sugary drinks and alcohol.",
    },
    "Calcium": {
        "aliases": ["serum calcium", "calcium"],
        "unit": "mg/dL", "low": 8.5, "high": 10.5, "note": "",
    },
}

NUM = r"(\d+(?:\.\d+)?)"
UNIT_RE = r"(mg/dl|g/dl|ng/ml|pg/ml|µg/dl|ug/dl|mcg/dl|µiu/ml|uiu/ml|miu/l|mmol/l|iu/l|u/l|%|mg/l)"
RANGE_RE = re.compile(NUM + r"\s*(?:-|–|to)\s*" + NUM)
LT_RE = re.compile(r"(?:<|less than|upto|up to)\s*" + NUM, re.I)
GT_RE = re.compile(r"(?:>|more than|greater than)\s*" + NUM, re.I)


# ------------------------------------------------------------------ extraction
def tesseract_available() -> bool:
    return shutil.which("tesseract") is not None


def extract_text(file_bytes: bytes, filename: str) -> tuple[str, str]:
    """Return (text, method). Uses the PDF text layer when present, otherwise OCR."""
    name = filename.lower()
    if name.endswith(".txt"):
        return file_bytes.decode("utf-8", errors="ignore"), "plain text"
    if name.endswith(".pdf"):
        text = ""
        try:
            import pdfplumber

            with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                text = "\n".join((p.extract_text() or "") for p in pdf.pages)
        except Exception:
            text = ""
        if len(text.strip()) > 40:
            return text, "PDF text layer"
        return _ocr_pdf(file_bytes), "OCR (scanned PDF)"
    return _ocr_image(file_bytes), "OCR (image)"


def _ocr_image(file_bytes: bytes) -> str:
    if not tesseract_available():
        raise RuntimeError("Tesseract OCR is not installed on this machine. Install it to read images (see README).")
    import pytesseract
    from PIL import Image, ImageOps

    img = Image.open(io.BytesIO(file_bytes))
    img = ImageOps.grayscale(ImageOps.exif_transpose(img))
    if img.width < 1500:
        scale = 1500 / img.width
        img = img.resize((int(img.width * scale), int(img.height * scale)))
    return pytesseract.image_to_string(img, config="--psm 6")


def _ocr_pdf(file_bytes: bytes) -> str:
    if not tesseract_available():
        raise RuntimeError("This PDF has no text layer and Tesseract OCR is not installed (see README).")
    import pypdfium2 as pdfium
    import pytesseract

    pdf = pdfium.PdfDocument(file_bytes)
    parts = []
    for i in range(min(len(pdf), 10)):
        img = pdf[i].render(scale=2.5).to_pil().convert("L")
        parts.append(pytesseract.image_to_string(img, config="--psm 6"))
    return "\n".join(parts)


# ------------------------------------------------------------------ parsing
def _match_test(line_lower: str) -> tuple[str, int] | None:
    """Find the canonical test whose alias appears earliest/longest in the line."""
    best = None
    for canon, meta in KNOWN_TESTS.items():
        for alias in sorted(meta["aliases"], key=len, reverse=True):
            m = re.search(r"(?<![a-z])" + re.escape(alias) + r"(?![a-z])", line_lower)
            if m:
                cand = (canon, m.end(), len(alias))
                if best is None or cand[2] > best[2]:
                    best = cand
                break
    return (best[0], best[1]) if best else None


def parse_lab_text(text: str) -> pd.DataFrame:
    """Turn raw report text into rows of Test / Value / Unit / Ref low / Ref high / Source line."""
    rows: list[dict] = []
    seen: set[str] = set()
    for raw in text.splitlines():
        line = raw.strip()
        if len(line) < 3:
            continue
        low = line.lower().replace(",", "")
        hit = _match_test(low)
        if not hit:
            continue
        canon, end = hit
        if canon in seen:
            continue
        rest = re.sub(r"\([^)]*\)", " ", low[end:])  # drop "(25-OH)" style qualifiers
        rest = re.sub(r"^[\s\-:]*(?:oh|hydroxy)\b", " ", rest)
        rng = RANGE_RE.search(rest)
        # value = first number after the test name that isn't the start of the range
        value = None
        for m in re.finditer(NUM, rest):
            if rng and rng.start() <= m.start() < rng.end():
                continue
            # skip numbers glued to letters (e.g. "b12", "25-oh") that are part of the name
            before = rest[max(m.start() - 1, 0): m.start()]
            if before.isalpha():
                continue
            value = float(m.group(1))
            break
        if value is None:
            continue
        unit_m = re.search(UNIT_RE, rest, re.I)
        unit = unit_m.group(1) if unit_m else KNOWN_TESTS[canon]["unit"]
        ref_low = ref_high = None
        src = "report"
        if rng:
            ref_low, ref_high = float(rng.group(1)), float(rng.group(2))
        elif (lt := LT_RE.search(rest)):
            ref_high = float(lt.group(1))
        elif (gt := GT_RE.search(rest)):
            ref_low = float(gt.group(1))
        else:
            ref_low, ref_high = KNOWN_TESTS[canon]["low"], KNOWN_TESTS[canon]["high"]
            src = "typical"
        rows.append(
            {
                "Test": canon, "Value": value, "Unit": _pretty_unit(unit),
                "Ref low": ref_low, "Ref high": ref_high, "Range source": src, "Source line": line,
            }
        )
        seen.add(canon)
    cols = ["Test", "Value", "Unit", "Ref low", "Ref high", "Range source", "Source line"]
    return pd.DataFrame(rows, columns=cols)


def _pretty_unit(u: str) -> str:
    m = {"mg/dl": "mg/dL", "g/dl": "g/dL", "ng/ml": "ng/mL", "pg/ml": "pg/mL", "ug/dl": "µg/dL", "mcg/dl": "µg/dL",
         "µg/dl": "µg/dL", "uiu/ml": "µIU/mL", "µiu/ml": "µIU/mL", "mmol/l": "mmol/L", "iu/l": "IU/L", "u/l": "U/L",
         "mg/l": "mg/L", "miu/l": "mIU/L"}
    return m.get(u.lower(), u)


def flag(value, low, high) -> str:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return "-"
    if low is not None and not pd.isna(low) and v < float(low):
        return "Below range"
    if high is not None and not pd.isna(high) and v > float(high):
        return "Above range"
    return "Within range"


def note_for(test: str) -> str:
    return KNOWN_TESTS.get(test, {}).get("note", "")


SAMPLE_REPORT = """CITY DIAGNOSTIC LABORATORY
Patient: Demo User        Age/Sex: 32/F        Date: 12/11/2026
TEST                         RESULT    UNIT     REFERENCE RANGE
Fasting Blood Sugar          108       mg/dL    70 - 100
HbA1c                        5.9       %        4.0 - 5.6
Total Cholesterol            212       mg/dL    < 200
Triglycerides                168       mg/dL    < 150
HDL Cholesterol              44        mg/dL    > 40
LDL Cholesterol              134       mg/dL    < 100
Haemoglobin                  11.4      g/dL     12.0 - 15.5
Vitamin D (25-OH)            18.2      ng/mL    30 - 100
Vitamin B12                  245       pg/mL    200 - 900
TSH                          2.1       uIU/mL   0.4 - 4.0
"""
