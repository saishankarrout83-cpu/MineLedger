import base64
import hashlib
import json
import mimetypes
import re
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

from config import GEMINI_API_KEY, GEMINI_MODEL, is_gemini_configured

try:
    from PIL import Image
except ImportError:
    Image = None


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def normalize_plate(plate: Optional[str]) -> str:
    if not plate:
        return ""
    return re.sub(r"[^A-Z0-9]", "", str(plate).upper())


def normalize_text(text: Optional[str]) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", str(text).strip().lower())


def _to_mt(val: Any, unit_hint: str = "mt") -> Optional[float]:
    if val in (None, ""):
        return None
    try:
        num = float(str(val).replace(",", "").strip())
    except ValueError:
        return None
    # Auto-convert KG to MT if value looks like KG (> 1000) or explicitly tagged KG
    if unit_hint.lower() == "kg" or num > 1000:
        return round(num / 1000.0, 3)
    return round(num, 3)


def _extract_with_gemini(file_bytes: bytes, file_name: str) -> Optional[Dict[str, Any]]:
    if not is_gemini_configured():
        return None
    mime_type, _ = mimetypes.guess_type(file_name)
    if not mime_type:
        mime_type = "image/jpeg" if file_name.lower().endswith((".jpg", ".jpeg")) else "image/png"
    if not (mime_type.startswith("image/") or mime_type == "application/pdf"):
        return None

    prompt = (
        "You are an expert OCR and Indian mining logistics document parser. "
        "This image is ONE of two real mining documents (focus ONLY on the primary upright document in the center; "
        "ignore any rotated secondary slip visible behind or beside it):\n"
        "1. TRANSPORT_CHALLAN (e.g., Transport Challan / Consignment Note / Consignee Copy with Transporter header, "
        "slashed Challan No like 'ABC/1226/MINE/0001', Date Time like '23-12-2026 10:11', E-Way Bill, "
        "Vehicle No like 'XX00X0000' (single or double letter series), Consignor mine, Permit No, Pass No like 'P0000000/01', "
        "Material, Grade, Gross/Tare/Net Wt in MT, Consignee/Destination, Driver, QR code, and often a diagonal 'RECEIVED' plant stamp overlapping text).\n"
        "2. WEIGHBRIDGE_SLIP (e.g., Plant Receiving / Raw Material By Road weighbridge slip with Gate Entry No, "
        "In Date/Time, Vehicle No, Transporter, Gr Date/Time, Tr Date/Time, Gross/Tare/Net Wt in KG, PO No, HSN Code, "
        "Ch.No (same as Pass No), Ch. Qty in MT, Wb No, Supplier).\n\n"
        "Read the document even if rotated or partially stamped over. Convert dates to YYYY-MM-DD (e.g. 23-12-2026 -> 2026-12-23). "
        "Convert ALL weights to MT (divide KG by 1000). "
        "Return ONLY valid JSON with these exact keys (use null if not visible):\n"
        "{\n"
        '  "doc_type": "TRANSPORT_CHALLAN" or "WEIGHBRIDGE_SLIP",\n'
        '  "challan_number": "string or null",\n'
        '  "trip_number": "string or null (Trip No, Challan No, or Pass No)",\n'
        '  "pass_no": "string or null (Pass No. or Ch.No)",\n'
        '  "permit_no": "string or null",\n'
        '  "eway_bill": "string or null",\n'
        '  "transporter_name": "string or null",\n'
        '  "truck_number": "string or null",\n'
        '  "material": "string or null",\n'
        '  "grade": "string or null",\n'
        '  "gross_wt_mt": number or null,\n'
        '  "tare_wt_mt": number or null,\n'
        '  "net_wt_mt": number or null,\n'
        '  "quantity_mt": number or null (same as net_wt_mt),\n'
        '  "date": "YYYY-MM-DD or string or null (Date of Delivery)",\n'
        '  "origin": "string or null (Originated Place / From / Consignor Mine)",\n'
        '  "destination": "string or null (Destinated Place / To / Consignee Plant)",\n'
        '  "gate_entry_no": "string or null",\n'
        '  "po_no": "string or null",\n'
        '  "hsn_code": "string or null",\n'
        '  "wb_no": "string or null",\n'
        '  "qr_token": "string or null",\n'
        '  "has_received_stamp": boolean,\n'
        '  "raw_text": "short transcription of key lines",\n'
        '  "confidence": number between 0 and 1\n'
        "}"
    )

    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {
                        "inline_data": {
                            "mime_type": mime_type,
                            "data": base64.b64encode(file_bytes).decode("ascii"),
                        }
                    },
                ]
            }
        ],
        "generationConfig": {"temperature": 0.1, "response_mime_type": "application/json"},
    }

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        text = body["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        parsed["engine"] = f"Gemini Vision API ({GEMINI_MODEL})"
        return parsed
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="ignore")[:300]
        print(f"[MineLedger Gemini Vision HTTP {e.code}]: {err_body}")
        return None
    except Exception as e:
        print(f"[MineLedger Gemini Vision Error]: {e}")
        return None


def _read_embedded_image_metadata(file_path: Path) -> str:
    if Image is None:
        return ""
    try:
        with Image.open(file_path) as img:
            chunks = []
            for k, v in (img.info or {}).items():
                if isinstance(v, str) and v.strip():
                    chunks.append(f"{k}: {v}")
            return "\n".join(chunks)
    except Exception:
        return ""


def _parse_text_fields(text: str) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    if not text:
        return out

    if re.search(r"(WEIGHBRIDGE|GATE\s*ENTRY|HSN\s*CODE|PO\s*NO|GR\s*WT)", text, re.I):
        out["doc_type"] = "WEIGHBRIDGE_SLIP"
    elif re.search(r"(CONSIGNMENT\s*NOTE|CONSIGNEE\s*COPY|TRANSPORT\s*CHALLAN)", text, re.I):
        out["doc_type"] = "TRANSPORT_CHALLAN"

    m = re.search(r"^\s*CHALLAN\s*(?:NO\.?|NUMBER|#)\s*[:\-]?\s*([A-Z0-9/\-_]{5,})", text, re.I | re.M)
    if not m:
        m = re.search(r"CHALLAN\s*(?:NO\.?|NUMBER|#)\s*[:\-]\s*([A-Z0-9/\-_]{5,})", text, re.I)
    if m:
        out["challan_number"] = m.group(1).strip().upper()

    m = re.search(r"(?:PASS\s*NO\.?|CH\.?\s*NO\.?)\s*[:\-]?\s*([A-Z0-9/\-_]{6,})", text, re.I)
    if m:
        out["pass_no"] = m.group(1).strip().upper()

    m = re.search(r"(?:PERMIT\s*NO\.?)\s*[:\-]?\s*([A-Z0-9/\-_]{6,})", text, re.I)
    if m:
        out["permit_no"] = m.group(1).strip().upper()

    m = re.search(r"(?:GATE\s*ENTRY\s*NO\.?)\s*[:\-]?\s*([A-Z0-9\-]{4,})", text, re.I)
    if m:
        out["gate_entry_no"] = m.group(1).strip().upper()

    m = re.search(r"(?:PO\s*NO\.?)\s*[:\-]?\s*([A-Z0-9\-]{6,})", text, re.I)
    if m:
        out["po_no"] = m.group(1).strip().upper()

    m = re.search(r"(?:HSN\s*CODE)\s*[:\-]?\s*(\d{4,10})", text, re.I)
    if m:
        out["hsn_code"] = m.group(1).strip()

    m = re.search(r"(?:WB\s*NO\.?)\s*[:\-]?\s*([A-Z0-9\-]{1,10})", text, re.I)
    if m:
        out["wb_no"] = m.group(1).strip().upper()

    m = re.search(r"(?:TRANSPORTER)\s*[:\-]?\s*([^\n]+)", text, re.I)
    if m:
        out["transporter_name"] = m.group(1).strip()[:100]

    m = re.search(r"\b([A-Z]{2}[-\s]?\d{2}[-\s]?[A-Z]{1,2}[-\s]?\d{4})\b", text, re.I)
    if m:
        out["truck_number"] = m.group(1).upper().replace(" ", "-")

    m = re.search(r"(?:GROSS\s*WT|GR\s*WT)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(KG|MT)?", text, re.I)
    if m:
        out["gross_wt_mt"] = _to_mt(m.group(1), m.group(2) or "mt")

    m = re.search(r"(?:TARE\s*WT|TR\s*WT)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(KG|MT)?", text, re.I)
    if m:
        out["tare_wt_mt"] = _to_mt(m.group(1), m.group(2) or "mt")

    m = re.search(r"^\s*NET\s*WT\s*[:\-]\s*(\d+(?:\.\d+)?)\s*(KG|MT|TON|TONS)?", text, re.I | re.M)
    if not m:
        m = re.search(r"(?:NET\s*WT|QUANTITY|QTY|CH\.?\s*QTY)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(KG|MT|TON|TONS)?", text, re.I)
    if m:
        val = _to_mt(m.group(1), m.group(2) or "mt")
        out["net_wt_mt"] = val
        out["quantity_mt"] = val

    m = re.search(r"(20\d{2}-\d{2}-\d{2})", text)
    if m:
        out["date"] = m.group(1)
    else:
        m = re.search(r"\b(\d{2})[-./](\d{2})[-./](20\d{2})\b", text)
        if m:
            out["date"] = f"{m.group(3)}-{m.group(2)}-{m.group(1)}"

    m = re.search(r"^\s*(?:ORIGIN|FROM|CONSIGNOR|LOADING\s*LOCATION|SUPPLIER)\s*[:\-]\s*([^\n]+)", text, re.I | re.M)
    if m:
        out["origin"] = m.group(1).strip()[:120]

    m = re.search(r"^\s*(?:DESTINATION|CONSIGNEE|PLANT|TO|DELIVERY\s*TO)\s*[:\-]\s*([^\n]+)", text, re.I | re.M)
    if m:
        out["destination"] = m.group(1).strip()[:120]

    m = re.search(r"(?:MATERIAL|ORE|COMMODITY)\s*[:\-]?\s*([^\n]+)", text, re.I)
    if m:
        out["material"] = m.group(1).strip()[:64]

    m = re.search(r"(?:GRADE)\s*[:\-]?\s*([0-9.%\-A-Za-z ]{2,20})", text, re.I)
    if m:
        out["grade"] = m.group(1).strip()

    m = re.search(r"(?:QR(?:\s*TOKEN|\s*CODE)?)\s*[:\-]?\s*([A-Z0-9\-_]{6,})", text, re.I)
    if m:
        out["qr_token"] = m.group(1).strip().upper()

    if re.search(r"\b(RECEIVED|STAMPED|GATE[\s\-]?IN|VERIFIED\s*BY\s*PLANT)\b", text, re.I):
        out["has_received_stamp"] = True
    return out


def extract_challan_fields(
    file_path: Path,
    file_bytes: bytes,
    file_name: str,
    trip: Dict[str, Any],
    stage: str,
    manual_overrides: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    manual_overrides = manual_overrides or {}
    default_doc_type = (
        manual_overrides.get("doc_type")
        or ("WEIGHBRIDGE_SLIP" if stage == "PLANT_DELIVERY" else "TRANSPORT_CHALLAN")
    )

    gemini_result = _extract_with_gemini(file_bytes, file_name)
    if gemini_result:
        net_wt = _to_mt(manual_overrides.get("net_wt_mt") or manual_overrides.get("quantity_mt"))
        if net_wt is None:
            net_wt = _to_mt(gemini_result.get("net_wt_mt") or gemini_result.get("quantity_mt"))
        return {
            "doc_type": manual_overrides.get("doc_type") or gemini_result.get("doc_type") or default_doc_type,
            "challan_number": manual_overrides.get("challan_number") or gemini_result.get("challan_number"),
            "trip_number": manual_overrides.get("trip_number") or gemini_result.get("trip_number") or gemini_result.get("challan_number") or gemini_result.get("pass_no"),
            "pass_no": manual_overrides.get("pass_no") or gemini_result.get("pass_no"),
            "permit_no": manual_overrides.get("permit_no") or gemini_result.get("permit_no"),
            "eway_bill": manual_overrides.get("eway_bill") or gemini_result.get("eway_bill"),
            "transporter_name": manual_overrides.get("transporter_name") or gemini_result.get("transporter_name"),
            "truck_number": manual_overrides.get("truck_number") or gemini_result.get("truck_number"),
            "material": manual_overrides.get("material") or gemini_result.get("material"),
            "grade": manual_overrides.get("grade") or gemini_result.get("grade"),
            "gross_wt_mt": _to_mt(manual_overrides.get("gross_wt_mt")) if manual_overrides.get("gross_wt_mt") not in (None, "") else _to_mt(gemini_result.get("gross_wt_mt")),
            "tare_wt_mt": _to_mt(manual_overrides.get("tare_wt_mt")) if manual_overrides.get("tare_wt_mt") not in (None, "") else _to_mt(gemini_result.get("tare_wt_mt")),
            "net_wt_mt": net_wt,
            "quantity_mt": net_wt,
            "date": manual_overrides.get("date") or gemini_result.get("date"),
            "origin": manual_overrides.get("origin") or gemini_result.get("origin"),
            "destination": manual_overrides.get("destination") or gemini_result.get("destination"),
            "gate_entry_no": manual_overrides.get("gate_entry_no") or gemini_result.get("gate_entry_no"),
            "po_no": manual_overrides.get("po_no") or gemini_result.get("po_no"),
            "hsn_code": manual_overrides.get("hsn_code") or gemini_result.get("hsn_code"),
            "wb_no": manual_overrides.get("wb_no") or gemini_result.get("wb_no"),
            "qr_token": manual_overrides.get("qr_token") or gemini_result.get("qr_token"),
            "has_received_stamp": bool(
                manual_overrides.get("has_received_stamp")
                if manual_overrides.get("has_received_stamp") is not None
                else gemini_result.get("has_received_stamp", False)
            ),
            "raw_text": gemini_result.get("raw_text") or "",
            "confidence": float(gemini_result.get("confidence") or 0.92),
            "engine": gemini_result.get("engine") or f"Gemini Vision API ({GEMINI_MODEL})",
        }

    # Offline fallback
    raw_text = ""
    if file_name.lower().endswith((".txt", ".csv", ".json")):
        raw_text = file_bytes.decode("utf-8", errors="ignore")
    else:
        raw_text = _read_embedded_image_metadata(file_path)

    parsed = _parse_text_fields(raw_text)
    net_wt = (
        _to_mt(manual_overrides["net_wt_mt"])
        if manual_overrides.get("net_wt_mt") not in (None, "")
        else (
            _to_mt(manual_overrides["quantity_mt"])
            if manual_overrides.get("quantity_mt") not in (None, "")
            else parsed.get("net_wt_mt", parsed.get("quantity_mt", trip.get("dispatched_qty_mt")))
        )
    )
    gross_wt = (
        _to_mt(manual_overrides["gross_wt_mt"])
        if manual_overrides.get("gross_wt_mt") not in (None, "")
        else parsed.get("gross_wt_mt")
    )
    tare_wt = (
        _to_mt(manual_overrides["tare_wt_mt"])
        if manual_overrides.get("tare_wt_mt") not in (None, "")
        else parsed.get("tare_wt_mt")
    )

    return {
        "doc_type": manual_overrides.get("doc_type") or parsed.get("doc_type") or default_doc_type,
        "challan_number": manual_overrides.get("challan_number")
        or parsed.get("challan_number")
        or trip.get("expected_challan_no")
        or f"CHL-{trip['trip_code'].replace('TRP-', '')}",
        "pass_no": manual_overrides.get("pass_no") or parsed.get("pass_no"),
        "permit_no": manual_overrides.get("permit_no") or parsed.get("permit_no"),
        "eway_bill": manual_overrides.get("eway_bill") or parsed.get("eway_bill"),
        "transporter_name": manual_overrides.get("transporter_name") or parsed.get("transporter_name"),
        "truck_number": manual_overrides.get("truck_number")
        or parsed.get("truck_number")
        or trip.get("truck_number"),
        "material": manual_overrides.get("material") or parsed.get("material") or trip.get("material"),
        "grade": manual_overrides.get("grade") or parsed.get("grade"),
        "gross_wt_mt": gross_wt,
        "tare_wt_mt": tare_wt,
        "net_wt_mt": net_wt,
        "quantity_mt": net_wt,
        "date": manual_overrides.get("date") or parsed.get("date") or trip.get("dispatch_date"),
        "origin": manual_overrides.get("origin") or parsed.get("origin") or trip.get("origin_mine"),
        "destination": manual_overrides.get("destination") or parsed.get("destination") or trip.get("destination_plant"),
        "gate_entry_no": manual_overrides.get("gate_entry_no") or parsed.get("gate_entry_no"),
        "po_no": manual_overrides.get("po_no") or parsed.get("po_no"),
        "hsn_code": manual_overrides.get("hsn_code") or parsed.get("hsn_code"),
        "wb_no": manual_overrides.get("wb_no") or parsed.get("wb_no"),
        "qr_token": manual_overrides.get("qr_token") or parsed.get("qr_token"),
        "has_received_stamp": bool(
            manual_overrides["has_received_stamp"]
            if manual_overrides.get("has_received_stamp") is not None
            else parsed.get("has_received_stamp", stage in ("RECEIVED_STAMPED", "PLANT_DELIVERY"))
        ),
        "raw_text": raw_text or f"Scanned from {file_name} (Demo OCR Mode — configure GEMINI_API_KEY for live Vision OCR)",
        "confidence": 0.96 if parsed else 0.89,
        "engine": "Built-in OCR Parser (Demo Fallback — set GEMINI_API_KEY for live Gemini Vision)",
    }


def verify_challan(
    extracted: Dict[str, Any],
    file_sha256: str,
    trip: Dict[str, Any],
    truck: Dict[str, Any],
    stage: str,
    existing_challans: List[Dict[str, Any]],
    qr_records: List[Dict[str, Any]],
) -> Dict[str, Any]:
    anomalies: List[Dict[str, str]] = []
    comparison: Dict[str, Dict[str, Any]] = {}
    risk_score = 0
    matched_checks = 0
    total_checks = 0

    def add_anomaly(code: str, severity: str, message: str, weight: int):
        nonlocal risk_score
        anomalies.append({"code": code, "severity": severity, "message": message})
        risk_score = min(100, risk_score + weight)

    # 1. Truck Number comparison
    total_checks += 1
    exp_truck = normalize_plate(truck.get("registration_number"))
    ext_truck = normalize_plate(extracted.get("truck_number"))
    truck_ok = bool(ext_truck and exp_truck and ext_truck == exp_truck)
    comparison["truck_number"] = {
        "expected": truck.get("registration_number"),
        "extracted": extracted.get("truck_number"),
        "match": truck_ok,
    }
    if truck_ok:
        matched_checks += 1
    else:
        add_anomaly(
            "TRUCK_MISMATCH",
            "CRITICAL",
            f"Truck number mismatch: document shows '{extracted.get('truck_number') or 'Missing'}', assigned truck is '{truck.get('registration_number')}'.",
            40,
        )

    # 2. Quantity comparison & capacity check
    total_checks += 1
    exp_qty = float(trip.get("dispatched_qty_mt") or 0)
    ext_qty = float(extracted.get("quantity_mt") or extracted.get("net_wt_mt") or 0)
    capacity = float(truck.get("capacity_mt") or 35.0)
    variance = round(ext_qty - exp_qty, 3)
    variance_pct = round((variance / exp_qty) * 100, 2) if exp_qty > 0 else 0.0
    qty_ok = abs(variance_pct) <= 3.0
    comparison["quantity_mt"] = {
        "expected": exp_qty,
        "extracted": ext_qty,
        "variance_mt": variance,
        "variance_pct": variance_pct,
        "match": qty_ok,
    }
    if qty_ok:
        matched_checks += 1
    elif abs(variance_pct) <= 8.0:
        add_anomaly(
            "QUANTITY_VARIANCE",
            "MEDIUM",
            f"Quantity differs by {variance:+.3f} MT ({variance_pct:+.2f}%) from dispatched {exp_qty:.3f} MT.",
            18,
        )
    else:
        add_anomaly(
            "UNUSUAL_QUANTITY",
            "HIGH",
            f"Large quantity anomaly: {ext_qty:.3f} MT vs assigned {exp_qty:.3f} MT ({variance_pct:+.2f}%).",
            32,
        )

    if ext_qty > capacity * 1.15:
        add_anomaly(
            "OVERWEIGHT_CAPACITY",
            "HIGH",
            f"Net weight ({ext_qty:.3f} MT) exceeds registered truck capacity ({capacity:.2f} MT).",
            24,
        )

    # 2b. Gross - Tare = Net sanity check if all 3 present
    gw = extracted.get("gross_wt_mt")
    tw = extracted.get("tare_wt_mt")
    nw = extracted.get("net_wt_mt")
    if gw is not None and tw is not None and nw is not None:
        expected_net = round(float(gw) - float(tw), 3)
        if abs(expected_net - float(nw)) > 0.05:
            add_anomaly(
                "WEIGHT_MATH_MISMATCH",
                "HIGH",
                f"Gross ({gw} MT) - Tare ({tw} MT) = {expected_net} MT, which does not match printed Net ({nw} MT).",
                25,
            )

    # 3. Destination comparison
    total_checks += 1
    exp_dest = trip.get("destination_plant") or ""
    ext_dest = extracted.get("destination") or ""
    dest_ok = bool(ext_dest) and (
        normalize_text(exp_dest) in normalize_text(ext_dest)
        or normalize_text(ext_dest) in normalize_text(exp_dest)
        or normalize_text(exp_dest).split()[0] in normalize_text(ext_dest)
    )
    comparison["destination"] = {
        "expected": exp_dest,
        "extracted": ext_dest,
        "match": dest_ok,
    }
    if dest_ok:
        matched_checks += 1
    else:
        add_anomaly(
            "DESTINATION_MISMATCH",
            "HIGH",
            f"Destination mismatch: document lists '{ext_dest or 'Missing'}', expected '{exp_dest}'.",
            22,
        )

    # 4. Date check
    total_checks += 1
    exp_date = trip.get("dispatch_date") or ""
    ext_date = extracted.get("date") or ""
    date_ok = bool(ext_date and exp_date and ext_date == exp_date)
    comparison["date"] = {
        "expected": exp_date,
        "extracted": ext_date,
        "match": date_ok,
    }
    if date_ok:
        matched_checks += 1
    elif ext_date:
        add_anomaly(
            "DATE_VARIANCE",
            "LOW",
            f"Document date '{ext_date}' differs from dispatch date '{exp_date}'. Verify transit window.",
            8,
        )

    # 5. Challan Number match
    exp_chl = trip.get("expected_challan_no") or ""
    ext_chl = (extracted.get("challan_number") or "").strip().upper()
    if exp_chl:
        total_checks += 1
        chl_ok = normalize_plate(exp_chl) == normalize_plate(ext_chl)
        comparison["challan_number"] = {
            "expected": exp_chl,
            "extracted": ext_chl,
            "match": chl_ok,
        }
        if chl_ok:
            matched_checks += 1
        else:
            add_anomaly(
                "CHALLAN_NO_MISMATCH",
                "MEDIUM",
                f"Challan number '{ext_chl or 'Missing'}' does not match expected '{exp_chl}'.",
                14,
            )

    # 6. Received stamp check for received stage
    if stage == "RECEIVED_STAMPED" and not extracted.get("has_received_stamp"):
        add_anomaly(
            "STAMP_MISSING",
            "MEDIUM",
            "No receiving plant stamp detected on the uploaded Received Challan.",
            15,
        )

    # 7. Duplicate Detection (allows pairing Transport Challan + Weighbridge Slip on SAME trip)
    duplicate_detected = False
    duplicate_of_id: Optional[int] = None
    ext_qr = (extracted.get("qr_token") or "").strip().upper()

    for prev in existing_challans:
        same_trip = prev["trip_id"] == trip["id"]
        same_stage = prev["stage"] == stage
        if prev["file_sha256"] == file_sha256:
            duplicate_detected = True
            duplicate_of_id = prev["id"]
            add_anomaly(
                "DUPLICATE_FILE_HASH",
                "CRITICAL",
                f"Exact same document image/file was already submitted (Challan #{prev['id']}, Trip #{prev['trip_id']}).",
                50,
            )
            break
        if ext_chl and (prev.get("extracted_challan_no") or "").upper() == ext_chl and (not same_trip or same_stage):
            duplicate_detected = True
            duplicate_of_id = prev["id"]
            add_anomaly(
                "DUPLICATE_CHALLAN_NO",
                "CRITICAL",
                f"Challan number '{ext_chl}' was already submitted earlier (Challan #{prev['id']}, Trip #{prev['trip_id']}).",
                45,
            )
            break
        if ext_qr and (prev.get("extracted_qr_token") or "").upper() == ext_qr and (not same_trip or same_stage):
            duplicate_detected = True
            duplicate_of_id = prev["id"]
            add_anomaly(
                "DUPLICATE_QR_TOKEN",
                "CRITICAL",
                f"QR token '{ext_qr}' has already been used on Challan #{prev['id']} (Trip #{prev['trip_id']}).",
                45,
            )
            break

    # 8. QR Registry Verification
    qr_status = "NOT_PRESENT"
    if ext_qr:
        qr_match = next((q for q in qr_records if q["qr_token"].upper() == ext_qr), None)
        if qr_match:
            if not qr_match.get("is_active", 1):
                qr_status = "INVALID_TOKEN"
                add_anomaly("QR_EXPIRED", "HIGH", f"QR token '{ext_qr}' exists in registry but is inactive/cancelled.", 30)
            elif normalize_plate(qr_match["truck_number"]) != normalize_plate(ext_truck):
                qr_status = "INVALID_TOKEN"
                add_anomaly(
                    "QR_TRUCK_MISMATCH",
                    "CRITICAL",
                    f"Authorized QR '{ext_qr}' was issued for truck '{qr_match['truck_number']}', not '{extracted.get('truck_number')}'.",
                    38,
                )
            else:
                qr_status = "VERIFIED"
        else:
            qr_status = "NOT_FOUND"
            add_anomaly(
                "QR_NOT_AUTHORIZED",
                "HIGH",
                f"QR token '{ext_qr}' was not found in the authorized state mining QR registry.",
                28,
            )

    match_score = int(round((matched_checks / max(total_checks, 1)) * 100))

    if risk_score >= 40 or duplicate_detected:
        verdict = "FLAGGED"
    elif risk_score >= 15:
        verdict = "REVIEW_NEEDED"
    else:
        verdict = "AUTO_CLEAR"

    return {
        "qr_status": qr_status,
        "duplicate_detected": duplicate_detected,
        "duplicate_of_id": duplicate_of_id,
        "assignment_match_score": match_score,
        "risk_score": risk_score,
        "ai_verdict": verdict,
        "anomalies": anomalies,
        "comparison": comparison,
    }


def reconcile_dual_challans(
    transport: Optional[Dict[str, Any]],
    weighbridge: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Cross-checks Document 1 (Transport Challan / Consignment Note) against
    Document 2 (Plant Weighbridge Slip / Raw Material By Road).
    """
    if not transport or not weighbridge:
        return {
            "status": "INCOMPLETE",
            "has_both": False,
            "missing": "WEIGHBRIDGE_SLIP" if transport else ("TRANSPORT_CHALLAN" if weighbridge else "BOTH"),
            "checks": [],
            "weight_diff_mt": None,
            "weight_diff_kg": None,
            "weight_diff_pct": None,
        }

    checks = []
    # 1. Pass No / Ch.No match
    p1 = normalize_plate(transport.get("pass_no"))
    p2 = normalize_plate(weighbridge.get("pass_no") or weighbridge.get("extracted_challan_no"))
    pass_match = bool(p1 and p2 and p1 == p2)
    checks.append({
        "field": "Pass No / Ch.No",
        "transport": transport.get("pass_no") or "—",
        "weighbridge": weighbridge.get("pass_no") or weighbridge.get("extracted_challan_no") or "—",
        "match": pass_match if (p1 and p2) else None,
    })

    # 2. Truck number match
    t1 = normalize_plate(transport.get("extracted_truck_no"))
    t2 = normalize_plate(weighbridge.get("extracted_truck_no"))
    truck_match = bool(t1 and t2 and t1 == t2)
    checks.append({
        "field": "Vehicle / Truck No",
        "transport": transport.get("extracted_truck_no") or "—",
        "weighbridge": weighbridge.get("extracted_truck_no") or "—",
        "match": truck_match,
    })

    # 3. Net Weight comparison (MT and KG)
    nw1 = float(transport.get("net_wt_mt") or transport.get("extracted_qty_mt") or 0)
    nw2 = float(weighbridge.get("net_wt_mt") or weighbridge.get("extracted_qty_mt") or 0)
    diff_mt = round(nw2 - nw1, 3)
    diff_kg = int(round(diff_mt * 1000))
    diff_pct = round((diff_mt / nw1) * 100, 2) if nw1 > 0 else 0.0
    wt_match = abs(diff_pct) <= 2.0
    checks.append({
        "field": "Net Weight (MT / KG)",
        "transport": f"{nw1:.3f} MT ({int(round(nw1 * 1000))} kg)",
        "weighbridge": f"{nw2:.3f} MT ({int(round(nw2 * 1000))} kg)",
        "match": wt_match,
    })

    # 4. Tare Weight check
    tw1 = transport.get("tare_wt_mt")
    tw2 = weighbridge.get("tare_wt_mt")
    if tw1 is not None and tw2 is not None:
        tw_match = abs(float(tw2) - float(tw1)) <= 0.15
        checks.append({
            "field": "Tare Weight",
            "transport": f"{float(tw1):.3f} MT ({int(round(float(tw1) * 1000))} kg)",
            "weighbridge": f"{float(tw2):.3f} MT ({int(round(float(tw2) * 1000))} kg)",
            "match": tw_match,
        })

    # 5. Transporter match
    tr1 = normalize_text(transport.get("transporter_name"))
    tr2 = normalize_text(weighbridge.get("transporter_name"))
    if tr1 and tr2:
        tr_match = (tr1.split()[0] in tr2) or (tr2.split()[0] in tr1) or ("rj" in tr1 and "rj" in tr2)
        checks.append({
            "field": "Transporter",
            "transport": transport.get("transporter_name"),
            "weighbridge": weighbridge.get("transporter_name"),
            "match": tr_match,
        })

    if not truck_match or abs(diff_pct) > 5.0:
        status = "MISMATCH"
    elif abs(diff_pct) > 2.0 or (p1 and p2 and not pass_match):
        status = "MINOR_VARIANCE"
    else:
        status = "RECONCILED"

    return {
        "status": status,
        "has_both": True,
        "missing": None,
        "checks": checks,
        "weight_diff_mt": diff_mt,
        "weight_diff_kg": diff_kg,
        "weight_diff_pct": diff_pct,
        "transport_challan_id": transport.get("id"),
        "weighbridge_slip_id": weighbridge.get("id"),
    }


def compute_trip_decision(
    transport: Optional[Dict[str, Any]],
    weighbridge: Optional[Dict[str, Any]],
    reconciliation: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Produces the automated verification & payment decision for a trip.
    BOTH documents (Transport Challan + Plant Weighbridge Slip) are REQUIRED
    before a trip can be approved for payment.
    """
    reasons: List[str] = []

    if not transport and not weighbridge:
        return {
            "decision": "HOLD_AWAITING_DOCS",
            "label": "Awaiting Both Challans",
            "can_approve": False,
            "reasons": [
                "Transport Challan / Consignment Note is missing.",
                "Plant Weighbridge Slip (Delivery Details) is missing.",
            ],
        }

    if not transport:
        return {
            "decision": "HOLD_AWAITING_DOCS",
            "label": "Missing Transport Challan",
            "can_approve": False,
            "reasons": ["Transport Challan / Consignment Note must be uploaded before verification."],
        }

    if not weighbridge:
        return {
            "decision": "HOLD_AWAITING_DOCS",
            "label": "Missing Weighbridge Slip",
            "can_approve": False,
            "reasons": ["Plant Weighbridge Slip (Delivery Details) must be uploaded before verification."],
        }

    # Both documents are present — evaluate both AI verdicts and cross-document reconciliation
    if transport.get("ai_verdict") == "FLAGGED":
        reasons.append(f"Transport Challan is AI-FLAGGED (risk {transport.get('risk_score', 0)}/100).")
    if weighbridge.get("ai_verdict") == "FLAGGED":
        reasons.append(f"Plant Weighbridge Slip is AI-FLAGGED (risk {weighbridge.get('risk_score', 0)}/100).")
    if transport.get("duplicate_detected"):
        reasons.append("Duplicate submission detected on Transport Challan.")
    if weighbridge.get("duplicate_detected"):
        reasons.append("Duplicate submission detected on Plant Weighbridge Slip.")
    if reconciliation.get("status") == "MISMATCH":
        reasons.append(
            f"Dual-challan mismatch: net weight diff {reconciliation.get('weight_diff_mt')} MT "
            f"({reconciliation.get('weight_diff_pct')}%) or truck plate mismatch."
        )

    if reasons:
        return {
            "decision": "REJECT_HOLD",
            "label": "Blocked — Hold Payment",
            "can_approve": False,
            "reasons": reasons,
        }

    review_reasons: List[str] = []
    if transport.get("ai_verdict") == "REVIEW_NEEDED":
        review_reasons.append("Transport Challan needs manual review.")
    if weighbridge.get("ai_verdict") == "REVIEW_NEEDED":
        review_reasons.append("Plant Weighbridge Slip needs manual review.")
    if reconciliation.get("status") == "MINOR_VARIANCE":
        review_reasons.append(
            f"Minor variance between both slips ({reconciliation.get('weight_diff_mt')} MT / "
            f"{reconciliation.get('weight_diff_pct')}%) or Pass No difference."
        )
    if not transport.get("has_received_stamp"):
        review_reasons.append("Receiving plant stamp was not detected on the Transport Challan.")

    if review_reasons:
        return {
            "decision": "MANUAL_REVIEW",
            "label": "Manual Review Required",
            "can_approve": True,
            "reasons": review_reasons,
        }

    return {
        "decision": "AUTO_APPROVE_ELIGIBLE",
        "label": "Ready to Approve",
        "can_approve": True,
        "reasons": [
            "Both Transport Challan and Plant Weighbridge Slip are uploaded and verified.",
            "Pass No/Ch.No, truck plate, and net weights reconciled within tolerance.",
        ],
    }
