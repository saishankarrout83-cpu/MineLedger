import json
from pathlib import Path
from typing import Dict, Any

from ai_verifier import extract_challan_fields, sha256_bytes, verify_challan
from auth import DEMO_PASSWORDS, hash_password
from config import UPLOADS_DIR
from database import db, utcnow_iso

try:
    from PIL import Image, ImageDraw, ImageFont, PngImagePlugin
except ImportError:
    Image = None


def _draw_sample_challan_png(
    file_path: Path,
    title: str,
    challan_no: str,
    truck_no: str,
    material: str,
    qty_mt: float,
    date_str: str,
    origin: str,
    destination: str,
    qr_token: str,
    stamped: bool = False,
) -> bytes:
    """Generates a realistic-looking sample challan PNG with embedded OCR metadata."""
    ocr_text = (
        f"TITLE: {title}\n"
        f"CHALLAN NO: {challan_no}\n"
        f"TRUCK NUMBER: {truck_no}\n"
        f"MATERIAL: {material}\n"
        f"QUANTITY: {qty_mt:.2f} MT\n"
        f"DATE: {date_str}\n"
        f"ORIGIN: {origin}\n"
        f"DESTINATION: {destination}\n"
        f"QR TOKEN: {qr_token}\n"
        f"STATUS: {'RECEIVED STAMPED BY PLANT' if stamped else 'DISPATCHED AT MINE GATE'}\n"
    )
    if Image is None:
        data = ocr_text.encode("utf-8")
        file_path.write_bytes(data)
        return data

    W, H = 900, 560
    img = Image.new("RGB", (W, H), "#FCFBF7")
    draw = ImageDraw.Draw(img)

    # Outer border
    draw.rectangle([16, 16, W - 16, H - 16], outline="#1E293B", width=3)
    draw.rectangle([24, 24, W - 24, 108], fill="#0F172A")

    # Header text
    try:
        font_lg = ImageFont.truetype("arial.ttf", 26)
        font_md = ImageFont.truetype("arial.ttf", 18)
        font_sm = ImageFont.truetype("arial.ttf", 14)
        font_bold = ImageFont.truetype("arialbd.ttf", 19)
    except Exception:
        font_lg = font_md = font_sm = font_bold = ImageFont.load_default()

    draw.text((44, 40), "MINING TRANSIT PASS / E-CHALLAN", fill="#F8FAFC", font=font_lg)
    draw.text((44, 74), f"{title}   |   State Directorate Verified Format", fill="#F59E0B", font=font_sm)

    # Draw simulated QR box on top right
    qx, qy, qs = W - 148, 128, 108
    draw.rectangle([qx, qy, qx + qs, qy + qs], fill="#FFFFFF", outline="#0F172A", width=2)
    seed_val = sum(ord(c) for c in qr_token)
    cell = 9
    for r in range(10):
        for c in range(10):
            # Finder corners
            in_corner = (r < 3 and c < 3) or (r < 3 and c >= 7) or (r >= 7 and c < 3)
            if in_corner or ((r * 13 + c * 7 + seed_val) % 3 == 0):
                draw.rectangle(
                    [qx + 9 + c * cell, qy + 9 + r * cell, qx + 17 + c * cell, qy + 17 + r * cell],
                    fill="#0F172A",
                )
    draw.text((qx - 6, qy + qs + 8), qr_token[:18], fill="#334155", font=font_sm)

    # Fields table
    rows = [
        ("Challan Number", challan_no),
        ("Truck Registration", truck_no),
        ("Material / Ore", material),
        ("Net Quantity (MT)", f"{qty_mt:.2f} MT"),
        ("Issue Date", date_str),
        ("Origin Mine / Pit", origin),
        ("Destination Plant", destination),
    ]
    y = 132
    for label, val in rows:
        draw.line([40, y + 36, W - 180, y + 36], fill="#CBD5E1", width=1)
        draw.text((46, y + 8), label.upper(), fill="#64748B", font=font_sm)
        draw.text((250, y + 6), str(val), fill="#0F172A", font=font_bold)
        y += 44

    # Footer signatures
    draw.text((46, 488), "Dispatch Officer Signature", fill="#475569", font=font_sm)
    draw.line([46, 482, 260, 482], fill="#64748B", width=1)
    draw.text((340, 488), "Driver Acknowledgement", fill="#475569", font=font_sm)
    draw.line([340, 482, 540, 482], fill="#64748B", width=1)
    draw.text((620, 488), "Weighbridge / Plant Gate", fill="#475569", font=font_sm)
    draw.line([620, 482, 850, 482], fill="#64748B", width=1)

    # Stamp seal if received
    if stamped:
        sx, sy = 640, 340
        draw.ellipse([sx, sy, sx + 180, sy + 110], outline="#059669", width=4)
        draw.ellipse([sx + 8, sy + 8, sx + 172, sy + 102], outline="#059669", width=2)
        draw.text((sx + 34, sy + 30), "RECEIVED", fill="#059669", font=font_bold)
        draw.text((sx + 28, sy + 56), f"{date_str} OK", fill="#047857", font=font_sm)

    meta = PngImagePlugin.PngInfo()
    meta.add_text("OCR_TEXT", ocr_text)
    meta.add_text("CHALLAN_NO", challan_no)
    meta.add_text("QR_TOKEN", qr_token)
    img.save(file_path, format="PNG", pnginfo=meta)
    return file_path.read_bytes()


def _draw_weighbridge_slip_png(
    file_path: Path,
    plant_name: str,
    gate_entry_no: str,
    vehicle_no: str,
    transporter: str,
    pass_no: str,
    po_no: str,
    hsn_code: str,
    material: str,
    ch_qty_mt: float,
    gross_kg: int,
    tare_kg: int,
    net_kg: int,
    wb_no: str,
    supplier: str,
    date_str: str,
    qr_token: str = "QR-WB-9006",
) -> bytes:
    """Generates a realistic Plant Weighbridge Slip PNG modeled on the user's real sample."""
    ocr_text = (
        f"TITLE: PLANT WEIGHBRIDGE SLIP - RAW MATERIAL BY ROAD\n"
        f"PLANT: {plant_name}\n"
        f"GATE ENTRY NO: {gate_entry_no}\n"
        f"TRUCK NUMBER: {vehicle_no}\n"
        f"TRANSPORTER: {transporter}\n"
        f"PASS NO: {pass_no}\n"
        f"CHALLAN NO: {pass_no}\n"
        f"PO NO: {po_no}\n"
        f"HSN CODE: {hsn_code}\n"
        f"MATERIAL: {material}\n"
        f"CH QTY: {ch_qty_mt:.2f} MT\n"
        f"GROSS WT: {gross_kg} KG\n"
        f"TARE WT: {tare_kg} KG\n"
        f"NET WT: {net_kg} KG\n"
        f"WB NO: {wb_no}\n"
        f"DESTINATION: {plant_name}\n"
        f"DATE: {date_str}\n"
        f"SUPPLIER: {supplier}\n"
        f"QR TOKEN: {qr_token}\n"
        f"STATUS: GATE-IN VERIFIED BY PLANT\n"
    )
    if Image is None:
        data = ocr_text.encode("utf-8")
        file_path.write_bytes(data)
        return data

    W, H = 920, 560
    img = Image.new("RGB", (W, H), "#FFFFFF")
    draw = ImageDraw.Draw(img)

    try:
        font_lg = ImageFont.truetype("arialbd.ttf", 22)
        font_md = ImageFont.truetype("arialbd.ttf", 15)
        font_sm = ImageFont.truetype("arial.ttf", 14)
        font_xs = ImageFont.truetype("arial.ttf", 12)
    except Exception:
        font_lg = font_md = font_sm = font_xs = ImageFont.load_default()

    draw.rectangle([16, 16, W - 16, H - 16], outline="#1E293B", width=2)
    draw.rectangle([16, 16, W - 16, 98], fill="#F1F5F9", outline="#1E293B", width=1)
    draw.text((34, 28), plant_name.upper(), fill="#0F172A", font=font_lg)
    draw.text((34, 58), "RAW MATERIAL BY ROAD  •  PLANT WEIGHBRIDGE / RECEIVING SLIP", fill="#475569", font=font_sm)
    draw.text((W - 220, 32), f"In Date : {date_str}", fill="#0F172A", font=font_sm)
    draw.text((W - 220, 56), "In Time : 18:31:33", fill="#0F172A", font=font_sm)

    # Left metadata
    left_rows = [
        ("Gate Entry No", gate_entry_no),
        ("Vehicle No", vehicle_no),
        ("Transporter", transporter),
        ("PO No", po_no),
        ("HSN Code", hsn_code),
    ]
    y = 118
    for label, val in left_rows:
        draw.text((36, y), f"{label:<14} : {val}", fill="#0F172A", font=font_sm)
        y += 28

    # Right weight summary
    draw.rectangle([520, 114, W - 36, 250], fill="#F8FAFC", outline="#CBD5E1", width=1)
    draw.text((540, 126), f"Gr Wt (Gross) : {gross_kg:,} KG  ({gross_kg/1000:.3f} MT)", fill="#0F172A", font=font_md)
    draw.text((540, 158), f"Tr Wt (Tare)  : {tare_kg:,} KG  ({tare_kg/1000:.3f} MT)", fill="#0F172A", font=font_md)
    draw.line([540, 190, W - 56, 190], fill="#94A3B8", width=1)
    draw.text((540, 202), f"Net Weight    : {net_kg:,} KG  ({net_kg/1000:.3f} MT)", fill="#059669", font=font_lg)

    # Detail table
    draw.rectangle([34, 286, W - 34, 326], fill="#0F172A")
    headers = [("Item", 44), ("PO / Pass (Ch.No)", 110), ("Material", 300), ("Ch.Qty", 470), ("Gr Wt (KG)", 545), ("Tr Wt (KG)", 640), ("Net Wt (KG)", 735), ("Wb", 838)]
    for txt, hx in headers:
        draw.text((hx, 298), txt, fill="#F8FAFC", font=font_xs)

    draw.rectangle([34, 326, W - 34, 412], fill="#FFFFFF", outline="#CBD5E1", width=1)
    draw.text((44, 344), "0001", fill="#0F172A", font=font_sm)
    draw.text((110, 338), po_no, fill="#0F172A", font=font_sm)
    draw.text((110, 362), f"Ch.No: {pass_no}", fill="#1D4ED8", font=font_xs)
    draw.text((300, 344), material, fill="#0F172A", font=font_sm)
    draw.text((300, 368), f"Supplier: {supplier[:26]}", fill="#64748B", font=font_xs)
    draw.text((470, 344), f"{ch_qty_mt:.2f}", fill="#0F172A", font=font_sm)
    draw.text((545, 344), f"{gross_kg}", fill="#0F172A", font=font_sm)
    draw.text((640, 344), f"{tare_kg}", fill="#0F172A", font=font_sm)
    draw.text((735, 344), f"{net_kg}", fill="#059669", font=font_md)
    draw.text((838, 344), wb_no, fill="#0F172A", font=font_sm)

    # Signature line
    draw.line([50, 492, 230, 492], fill="#64748B", width=1)
    draw.text((88, 500), "Weighbridge", fill="#475569", font=font_sm)
    draw.line([360, 492, 540, 492], fill="#64748B", width=1)
    draw.text((395, 500), "RMR Signature", fill="#475569", font=font_sm)
    draw.line([670, 492, 850, 492], fill="#64748B", width=1)
    draw.text((712, 500), "User Signature", fill="#475569", font=font_sm)

    # Stamp
    draw.ellipse([690, 418, 860, 480], outline="#059669", width=3)
    draw.text((718, 440), "WEIGHED OK", fill="#059669", font=font_md)

    meta = PngImagePlugin.PngInfo()
    meta.add_text("OCR_TEXT", ocr_text)
    meta.add_text("PASS_NO", pass_no)
    meta.add_text("QR_TOKEN", qr_token)
    img.save(file_path, format="PNG", pnginfo=meta)
    return file_path.read_bytes()


def _draw_sample_transport_note_png(
    file_path: Path,
    transporter: str,
    challan_no: str,
    vehicle_no: str,
    consignor: str,
    permit_no: str,
    pass_no: str,
    material: str,
    grade: str,
    gross_mt: float,
    tare_mt: float,
    net_mt: float,
    consignee: str,
    date_str: str,
    qr_token: str,
) -> bytes:
    """Generates a realistic Transport Challan / Consignment Note PNG modeled on the user's real sample."""
    ocr_text = (
        f"TITLE: TRANSPORT CHALLAN / CONSIGNMENT NOTE (CONSIGNEE COPY)\n"
        f"TRANSPORTER: {transporter}\n"
        f"CHALLAN NO: {challan_no}\n"
        f"DATE: {date_str}\n"
        f"TRUCK NUMBER: {vehicle_no}\n"
        f"ORIGIN: {consignor}\n"
        f"PERMIT NO: {permit_no}\n"
        f"PASS NO: {pass_no}\n"
        f"MATERIAL: {material}\n"
        f"GRADE: {grade}\n"
        f"GROSS WT: {gross_mt:.3f} MT\n"
        f"TARE WT: {tare_mt:.3f} MT\n"
        f"NET WT: {net_mt:.3f} MT\n"
        f"DESTINATION: {consignee}\n"
        f"QR TOKEN: {qr_token}\n"
        f"STATUS: RECEIVED STAMPED BY PLANT\n"
    )
    if Image is None:
        data = ocr_text.encode("utf-8")
        file_path.write_bytes(data)
        return data

    W, H = 700, 820
    img = Image.new("RGB", (W, H), "#FCFCFA")
    draw = ImageDraw.Draw(img)
    try:
        font_lg = ImageFont.truetype("arialbd.ttf", 22)
        font_md = ImageFont.truetype("arialbd.ttf", 16)
        font_sm = ImageFont.truetype("arial.ttf", 15)
        font_xs = ImageFont.truetype("arial.ttf", 13)
    except Exception:
        font_lg = font_md = font_sm = font_xs = ImageFont.load_default()

    draw.rectangle([18, 18, W - 18, H - 18], outline="#1E293B", width=2)
    draw.text((W - 180, 28), "CONSIGNEE COPY", fill="#475569", font=font_xs)
    draw.rectangle([34, 48, W - 34, 138], fill="#F1F5F9", outline="#94A3B8", width=1)
    draw.text((52, 62), transporter.upper(), fill="#0F172A", font=font_lg)
    draw.text((52, 92), "KEONJHAR, ODISHA - 758034  •  Licence No: TR8289/2016", fill="#475569", font=font_xs)
    draw.text((52, 114), "Transport Challan / Consignment Note", fill="#D97706", font=font_md)

    rows = [
        ("Challan No", challan_no),
        ("Date & Time", f"{date_str} 10:11"),
        ("Vehicle No", vehicle_no),
        ("Consignor (Mine)", consignor),
        ("Permit No", permit_no),
        ("Pass No", pass_no),
        ("Consignee", consignee),
    ]
    y = 160
    for label, val in rows:
        draw.text((40, y), label, fill="#64748B", font=font_sm)
        draw.text((210, y), str(val), fill="#0F172A", font=font_md if label in ("Pass No", "Vehicle No") else font_sm)
        draw.line([36, y + 30, W - 36, y + 30], fill="#E2E8F0", width=1)
        y += 40

    # Material / Weights box
    draw.rectangle([36, y + 10, W - 36, y + 48], fill="#0F172A")
    draw.text((48, y + 20), "Material", fill="#fff", font=font_xs)
    draw.text((230, y + 20), "Grade", fill="#fff", font=font_xs)
    draw.text((330, y + 20), "Gross Wt (MT)", fill="#fff", font=font_xs)
    draw.text((455, y + 20), "Tare Wt (MT)", fill="#fff", font=font_xs)
    draw.text((570, y + 20), "Net Wt (MT)", fill="#fff", font=font_xs)

    draw.rectangle([36, y + 48, W - 36, y + 96], fill="#FFFFFF", outline="#94A3B8", width=1)
    draw.text((48, y + 64), material, fill="#0F172A", font=font_sm)
    draw.text((230, y + 64), grade, fill="#0F172A", font=font_sm)
    draw.text((330, y + 64), f"{gross_mt:.3f}", fill="#0F172A", font=font_md)
    draw.text((455, y + 64), f"{tare_mt:.3f}", fill="#0F172A", font=font_md)
    draw.text((570, y + 64), f"{net_mt:.3f}", fill="#059669", font=font_md)

    # Received stamp
    draw.ellipse([215, 560, 480, 668], outline="#059669", width=4)
    draw.ellipse([223, 568, 472, 660], outline="#059669", width=2)
    draw.text((280, 588), "RECEIVED", fill="#059669", font=font_lg)
    draw.text((262, 622), f"PLANT GATE • {date_str}", fill="#047857", font=font_xs)

    # QR box
    qx, qy, qs = 290, 682, 92
    draw.rectangle([qx, qy, qx + qs, qy + qs], fill="#FFFFFF", outline="#0F172A", width=2)
    seed_val = sum(ord(c) for c in qr_token)
    for r in range(9):
        for c in range(9):
            corner = (r < 3 and c < 3) or (r < 3 and c >= 6) or (r >= 6 and c < 3)
            if corner or ((r * 11 + c * 5 + seed_val) % 3 == 0):
                draw.rectangle([qx + 6 + c * 9, qy + 6 + r * 9, qx + 14 + c * 9, qy + 14 + r * 9], fill="#0F172A")
    draw.text((qx - 10, qy + qs + 6), qr_token, fill="#334155", font=font_xs)

    draw.text((44, 760), "Receiving Point Signature", fill="#475569", font=font_xs)
    draw.text((W - 210, 760), "Authorised Signature", fill="#475569", font=font_xs)

    meta = PngImagePlugin.PngInfo()
    meta.add_text("OCR_TEXT", ocr_text)
    meta.add_text("PASS_NO", pass_no)
    meta.add_text("QR_TOKEN", qr_token)
    img.save(file_path, format="PNG", pnginfo=meta)
    return file_path.read_bytes()


def ensure_dual_challan_sample():
    """Creates TRP-1006 with BOTH real-format challans (Transport Challan + Weighbridge Slip)."""
    if db.get_one("trips", {"trip_code": "TRP-1006"}):
        return
    mc = db.get_one("users", {"email": "dispatch@kalingamines.in"})
    plant = db.get_one("users", {"email": "gate@paradeepsteel.in"})
    owner = db.get_one("users", {"email": "vikram@mohantyfleet.in"})
    truck = db.get_one("trucks", {"registration_number": "OD-09-AB-4421"})
    if not (mc and plant and owner and truck):
        return

    qr_tok = "QR-I3MS-9006F"
    if not db.get_one("qr_registry", {"qr_token": qr_tok}):
        db.insert(
            "qr_registry",
            {
                "qr_token": qr_tok,
                "challan_number": "RJL/1226/OMC/JILLING/9006",
                "truck_number": truck["registration_number"],
                "material": "Screened Fines",
                "authorized_qty_mt": 31.99,
                "origin_mine": "OMC Jilling Langalota Mine",
                "destination_plant": plant["organization"],
                "issued_date": "2026-12-23",
                "authority": "Odisha Mining Portal (i3MS Auth)",
                "is_active": True,
            },
        )

    tr6 = db.insert(
        "trips",
        {
            "trip_code": "TRP-1006",
            "mining_company_id": mc["id"],
            "plant_id": plant["id"],
            "truck_id": truck["id"],
            "driver_name": truck["driver_name"],
            "material": "Screened Fines (60.42%)",
            "origin_mine": "OMC Jilling Langalota Mine",
            "destination_plant": plant["organization"],
            "expected_challan_no": "RJL/1226/OMC/JILLING/9006",
            "dispatched_qty_mt": 31.99,
            "received_qty_mt": 32.22,
            "rate_per_mt": 490.0,
            "status": "UNLOADED",
            "dispatch_date": "2026-12-23",
            "arrived_at": "2026-12-23T18:31:33+00:00",
            "unloaded_at": "2026-12-23T19:05:00+00:00",
            "notes": "Complete dual-challan sample (Transport Challan + Plant Weighbridge Slip). Ready to approve!",
        },
    )

    # 1. Transport Challan / Consignment Note
    f1 = "sample_dual_transport_9006.png"
    p1 = UPLOADS_DIR / f1
    d1 = _draw_sample_transport_note_png(
        file_path=p1,
        transporter="RJ LOGISTIC PVT LTD",
        challan_no="RJL/1226/OMC/JILLING/9006",
        vehicle_no=truck["registration_number"],
        consignor="OMC Jilling Langalota Iron Ore Mines",
        permit_no="L122603998",
        pass_no="L122603998/53",
        material="Screened Fines",
        grade="60.42",
        gross_mt=47.470,
        tare_mt=15.480,
        net_mt=31.990,
        consignee=plant["organization"],
        date_str="2026-12-23",
        qr_token=qr_tok,
    )
    h1 = sha256_bytes(d1)
    ex1 = extract_challan_fields(p1, d1, f1, {**tr6, "truck_number": truck["registration_number"]}, "RECEIVED_STAMPED")
    v1 = verify_challan(ex1, h1, tr6, truck, "RECEIVED_STAMPED", db.select("challans"), db.select("qr_registry"))
    db.insert(
        "challans",
        {
            "trip_id": tr6["id"],
            "stage": "RECEIVED_STAMPED",
            "uploaded_by_id": owner["id"],
            "file_name": f1,
            "stored_path": f1,
            "file_sha256": h1,
            "raw_text": ex1["raw_text"],
            "extracted_challan_no": ex1["challan_number"],
            "extracted_truck_no": ex1["truck_number"],
            "extracted_qty_mt": ex1["quantity_mt"],
            "extracted_date": ex1["date"],
            "extracted_destination": ex1["destination"],
            "extracted_material": ex1["material"],
            "extracted_qr_token": ex1["qr_token"],
            "has_received_stamp": True,
            "doc_type": "TRANSPORT_CHALLAN",
            "pass_no": "L122603998/53",
            "permit_no": "L122603998",
            "transporter_name": "RJ LOGISTIC PVT LTD",
            "grade": "60.42",
            "gross_wt_mt": 47.470,
            "tare_wt_mt": 15.480,
            "net_wt_mt": 31.990,
            "qr_status": v1["qr_status"],
            "duplicate_detected": v1["duplicate_detected"],
            "duplicate_of_id": v1["duplicate_of_id"],
            "assignment_match_score": v1["assignment_match_score"],
            "ocr_confidence": 0.97,
            "risk_score": v1["risk_score"],
            "ai_verdict": v1["ai_verdict"],
            "anomalies_json": json.dumps(v1["anomalies"]),
            "comparison_json": json.dumps(v1["comparison"]),
            "extraction_engine": ex1["engine"],
            "review_status": "PENDING",
        },
    )

    # 2. Plant Weighbridge Slip (Delivery Details)
    f2 = "sample_dual_weighbridge_9006.png"
    p2 = UPLOADS_DIR / f2
    d2 = _draw_weighbridge_slip_png(
        file_path=p2,
        plant_name=plant["organization"],
        gate_entry_no="41119006",
        vehicle_no=truck["registration_number"],
        transporter="M/S RJ LOGISTIC PVT.LTD",
        pass_no="L122603998/53",
        po_no="4541033466",
        hsn_code="26011149",
        material="Screened IO Fines(60%-62%)-B",
        ch_qty_mt=31.99,
        gross_kg=47700,
        tare_kg=15480,
        net_kg=32220,
        wb_no="02",
        supplier="OMC Jilling Longalota Iron & Manganese Mines",
        date_str="2026-12-23",
        qr_token=qr_tok,
    )
    h2 = sha256_bytes(d2)
    ex2 = extract_challan_fields(
        p2,
        d2,
        f2,
        {**tr6, "truck_number": truck["registration_number"]},
        "PLANT_DELIVERY",
        manual_overrides={"challan_number": "RJL/1226/OMC/JILLING/9006", "pass_no": "L122603998/53"},
    )
    v2 = verify_challan(ex2, h2, tr6, truck, "PLANT_DELIVERY", db.select("challans"), db.select("qr_registry"))
    db.insert(
        "challans",
        {
            "trip_id": tr6["id"],
            "stage": "PLANT_DELIVERY",
            "uploaded_by_id": owner["id"],
            "file_name": f2,
            "stored_path": f2,
            "file_sha256": h2,
            "raw_text": ex2["raw_text"],
            "extracted_challan_no": "RJL/1226/OMC/JILLING/9006",
            "extracted_truck_no": ex2["truck_number"],
            "extracted_qty_mt": 32.220,
            "extracted_date": ex2["date"],
            "extracted_destination": plant["organization"],
            "extracted_material": "Screened IO Fines(60%-62%)-B",
            "extracted_qr_token": ex2["qr_token"],
            "has_received_stamp": True,
            "doc_type": "WEIGHBRIDGE_SLIP",
            "pass_no": "L122603998/53",
            "transporter_name": "M/S RJ LOGISTIC PVT.LTD",
            "gross_wt_mt": 47.700,
            "tare_wt_mt": 15.480,
            "net_wt_mt": 32.220,
            "gate_entry_no": "41119006",
            "po_no": "4541033466",
            "hsn_code": "26011149",
            "wb_no": "02",
            "qr_status": v2["qr_status"],
            "duplicate_detected": v2["duplicate_detected"],
            "duplicate_of_id": v2["duplicate_of_id"],
            "assignment_match_score": v2["assignment_match_score"],
            "ocr_confidence": 0.97,
            "risk_score": v2["risk_score"],
            "ai_verdict": v2["ai_verdict"],
            "anomalies_json": json.dumps(v2["anomalies"]),
            "comparison_json": json.dumps(v2["comparison"]),
            "extraction_engine": ex2["engine"],
            "review_status": "PENDING",
        },
    )
    db.insert(
        "activity_logs",
        {
            "actor_name": owner["name"],
            "actor_role": "truck_owner",
            "action": "DUAL_CHALLAN_READY",
            "summary": "Uploaded both Transport Challan & Plant Weighbridge Slip for TRP-1006 (Pass L122603998/53) — Reconciled (+0.230 MT / +0.72%)!",
            "trip_id": tr6["id"],
        },
    )


def ensure_demo_passwords():
    """Backfills hashed passwords for existing seeded accounts created before login was added."""
    for email, raw_pw in DEMO_PASSWORDS.items():
        u = db.get_one("users", {"email": email})
        if u and not u.get("password_hash"):
            db.update("users", u["id"], {"password_hash": hash_password(raw_pw)})


def ensure_demo_drivers():
    """Safely seeds linked truck_driver accounts so drivers have their own simple upload portal."""
    drivers = [
        {
            "name": "Ramesh Naik",
            "email": "ramesh@mohantyfleet.in",
            "role": "truck_driver",
            "organization": "Mohanty Bulk Transport",
            "phone": "+91 99371 22011",
        },
        {
            "name": "Dinesh Munda",
            "email": "dinesh@swaincarriers.in",
            "role": "truck_driver",
            "organization": "Swain Ore Carriers",
            "phone": "+91 94311 55409",
        },
    ]
    for drv in drivers:
        existing = db.get_one("users", {"email": drv["email"]})
        if existing:
            if not existing.get("password_hash"):
                db.update("users", existing["id"], {"password_hash": hash_password(DEMO_PASSWORDS[drv["email"]])})
            continue
        try:
            db.insert("users", {**drv, "password_hash": hash_password(DEMO_PASSWORDS[drv["email"]])})
        except Exception as e:
            # Safe on live Supabase if CHECK constraint on users.role hasn't been widened yet
            print(f"[Seed] Skipping driver {drv['email']} (run ALTER TABLE users role constraint in Supabase): {e}")


def seed_if_empty():
    if db.count("users") > 0:
        ensure_demo_passwords()
        ensure_demo_drivers()
        ensure_dual_challan_sample()
        return

    # 1. Users
    mining_co = db.insert(
        "users",
        {
            "name": "Rajesh Patnaik",
            "email": "dispatch@kalingamines.in",
            "role": "mining_company",
            "organization": "Kalinga Iron & Minerals Ltd.",
            "phone": "+91 94370 11220",
            "password_hash": hash_password(DEMO_PASSWORDS["dispatch@kalingamines.in"]),
        },
    )
    owner_1 = db.insert(
        "users",
        {
            "name": "Vikram Mohanty",
            "email": "vikram@mohantyfleet.in",
            "role": "truck_owner",
            "organization": "Mohanty Bulk Transport",
            "phone": "+91 98610 44321",
            "password_hash": hash_password(DEMO_PASSWORDS["vikram@mohantyfleet.in"]),
        },
    )
    owner_2 = db.insert(
        "users",
        {
            "name": "Santosh Swain",
            "email": "santosh@swaincarriers.in",
            "role": "truck_owner",
            "organization": "Swain Ore Carriers",
            "phone": "+91 94382 77819",
            "password_hash": hash_password(DEMO_PASSWORDS["santosh@swaincarriers.in"]),
        },
    )
    plant_1 = db.insert(
        "users",
        {
            "name": "Anita Deshmukh",
            "email": "gate@paradeepsteel.in",
            "role": "plant",
            "organization": "Paradeep Steel Plant (Gate-2)",
            "phone": "+91 6722 229801",
            "password_hash": hash_password(DEMO_PASSWORDS["gate@paradeepsteel.in"]),
        },
    )
    plant_2 = db.insert(
        "users",
        {
            "name": "Manoj Tripathy",
            "email": "receiving@kalinganagarpower.in",
            "role": "plant",
            "organization": "Kalinganagar Thermal & Steel",
            "phone": "+91 6726 261140",
            "password_hash": hash_password(DEMO_PASSWORDS["receiving@kalinganagarpower.in"]),
        },
    )

    # 2. Trucks
    t1 = db.insert(
        "trucks",
        {
            "registration_number": "OD-09-AB-4421",
            "owner_id": owner_1["id"],
            "driver_name": "Ramesh Naik",
            "driver_phone": "+91 99371 22011",
            "vehicle_type": "12-Wheeler Tipper",
            "capacity_mt": 28.0,
            "permit_number": "PER-OD-2026-8841",
            "status": "AVAILABLE",
        },
    )
    t2 = db.insert(
        "trucks",
        {
            "registration_number": "OD-05-CD-8832",
            "owner_id": owner_1["id"],
            "driver_name": "Bikash Behera",
            "driver_phone": "+91 98611 90432",
            "vehicle_type": "16-Wheeler Dumper",
            "capacity_mt": 34.0,
            "permit_number": "PER-OD-2026-9102",
            "status": "ON_TRIP",
        },
    )
    t3 = db.insert(
        "trucks",
        {
            "registration_number": "JH-05-XY-1904",
            "owner_id": owner_2["id"],
            "driver_name": "Dinesh Munda",
            "driver_phone": "+91 94311 55409",
            "vehicle_type": "12-Wheeler Tipper",
            "capacity_mt": 26.0,
            "permit_number": "PER-JH-2026-4410",
            "status": "ON_TRIP",
        },
    )
    t4 = db.insert(
        "trucks",
        {
            "registration_number": "OD-14-EF-7710",
            "owner_id": owner_2["id"],
            "driver_name": "Sunil Oram",
            "driver_phone": "+91 97762 31008",
            "vehicle_type": "14-Wheeler Tipper",
            "capacity_mt": 30.0,
            "permit_number": "PER-OD-2026-7733",
            "status": "AVAILABLE",
        },
    )

    # 3. Authorized QR Registry (simulates State Mining Portal e.g. i3MS)
    qr_data = [
        ("QR-I3MS-9001A", "CHL-2026-9001", "OD-09-AB-4421", "Iron Ore Fines", 25.4, "Joda East Pit-3", "Paradeep Steel Plant (Gate-2)", "2026-12-20"),
        ("QR-I3MS-9002B", "CHL-2026-9002", "OD-05-CD-8832", "Iron Ore Lumps", 31.0, "Barbil Block-B", "Kalinganagar Thermal & Steel", "2026-12-22"),
        ("QR-I3MS-9003C", "CHL-2026-9003", "JH-05-XY-1904", "Thermal Coal G-9", 24.0, "Talcher Colliery-4", "Kalinganagar Thermal & Steel", "2026-12-23"),
        ("QR-I3MS-9004D", "CHL-2026-9004", "OD-14-EF-7710", "Iron Ore Fines", 26.5, "Joda East Pit-3", "Paradeep Steel Plant (Gate-2)", "2026-12-24"),
        ("QR-I3MS-9005E", "CHL-2026-9005", "OD-09-AB-4421", "Bauxite Ore", 25.0, "Panchpatmali Mine", "Paradeep Steel Plant (Gate-2)", "2026-12-25"),
    ]
    for q in qr_data:
        db.insert(
            "qr_registry",
            {
                "qr_token": q[0],
                "challan_number": q[1],
                "truck_number": q[2],
                "material": q[3],
                "authorized_qty_mt": q[4],
                "origin_mine": q[5],
                "destination_plant": q[6],
                "issued_date": q[7],
                "authority": "Odisha Mining Portal (i3MS Auth)",
                "is_active": True,
            },
        )

    # 4. Trips across lifecycle stages
    tr1 = db.insert(
        "trips",
        {
            "trip_code": "TRP-1001",
            "mining_company_id": mining_co["id"],
            "plant_id": plant_1["id"],
            "truck_id": t1["id"],
            "driver_name": t1["driver_name"],
            "material": "Iron Ore Fines",
            "origin_mine": "Joda East Pit-3",
            "destination_plant": "Paradeep Steel Plant (Gate-2)",
            "expected_challan_no": "CHL-2026-9001",
            "dispatched_qty_mt": 25.4,
            "received_qty_mt": 25.32,
            "rate_per_mt": 480.0,
            "status": "PAID",
            "dispatch_date": "2026-12-20",
            "arrived_at": "2026-12-20T18:10:00+00:00",
            "unloaded_at": "2026-12-20T19:05:00+00:00",
            "verified_at": "2026-12-21T09:15:00+00:00",
            "notes": "Clean delivery, moisture within tolerance.",
        },
    )
    tr2 = db.insert(
        "trips",
        {
            "trip_code": "TRP-1002",
            "mining_company_id": mining_co["id"],
            "plant_id": plant_2["id"],
            "truck_id": t2["id"],
            "driver_name": t2["driver_name"],
            "material": "Iron Ore Lumps",
            "origin_mine": "Barbil Block-B",
            "destination_plant": "Kalinganagar Thermal & Steel",
            "expected_challan_no": "CHL-2026-9002",
            "dispatched_qty_mt": 31.0,
            "received_qty_mt": 30.88,
            "rate_per_mt": 460.0,
            "status": "VERIFIED",
            "dispatch_date": "2026-12-22",
            "arrived_at": "2026-12-22T20:15:00+00:00",
            "unloaded_at": "2026-12-22T21:00:00+00:00",
            "verified_at": "2026-12-23T08:45:00+00:00",
            "notes": "Approved by mining accounts; ready for payment release.",
        },
    )
    tr3 = db.insert(
        "trips",
        {
            "trip_code": "TRP-1003",
            "mining_company_id": mining_co["id"],
            "plant_id": plant_2["id"],
            "truck_id": t3["id"],
            "driver_name": t3["driver_name"],
            "material": "Thermal Coal G-9",
            "origin_mine": "Talcher Colliery-4",
            "destination_plant": "Kalinganagar Thermal & Steel",
            "expected_challan_no": "CHL-2026-9003",
            "dispatched_qty_mt": 24.0,
            "received_qty_mt": 21.3,
            "rate_per_mt": 410.0,
            "status": "DISCREPANCY",
            "dispatch_date": "2026-12-23",
            "arrived_at": "2026-12-23T17:40:00+00:00",
            "unloaded_at": "2026-12-23T18:20:00+00:00",
            "notes": "Shortage detected at plant weighbridge (2.70 MT loss).",
        },
    )
    tr4 = db.insert(
        "trips",
        {
            "trip_code": "TRP-1004",
            "mining_company_id": mining_co["id"],
            "plant_id": plant_1["id"],
            "truck_id": t4["id"],
            "driver_name": t4["driver_name"],
            "material": "Iron Ore Fines",
            "origin_mine": "Joda East Pit-3",
            "destination_plant": "Paradeep Steel Plant (Gate-2)",
            "expected_challan_no": "CHL-2026-9004",
            "dispatched_qty_mt": 26.5,
            "received_qty_mt": None,
            "rate_per_mt": 480.0,
            "status": "ARRIVED_PLANT",
            "dispatch_date": "2026-12-24",
            "arrived_at": "2026-12-25T10:20:00+00:00",
            "notes": "Truck waiting at weighbridge #2 for unloading confirmation.",
        },
    )
    tr5 = db.insert(
        "trips",
        {
            "trip_code": "TRP-1005",
            "mining_company_id": mining_co["id"],
            "plant_id": plant_1["id"],
            "truck_id": t1["id"],
            "driver_name": t1["driver_name"],
            "material": "Bauxite Ore",
            "origin_mine": "Panchpatmali Mine",
            "destination_plant": "Paradeep Steel Plant (Gate-2)",
            "expected_challan_no": "CHL-2026-9005",
            "dispatched_qty_mt": 25.0,
            "received_qty_mt": None,
            "rate_per_mt": 510.0,
            "status": "ASSIGNED",
            "dispatch_date": "2026-12-25",
            "notes": "Fresh dispatch assigned. Ready for departure challan upload.",
        },
    )

    # 5. Generate realistic sample challan PNGs and run AI verification
    def attach_sample_challan(
        trip: Dict[str, Any],
        truck: Dict[str, Any],
        uploader: Dict[str, Any],
        stage: str,
        file_name: str,
        title: str,
        challan_no: str,
        truck_no: str,
        qty_mt: float,
        qr_token: str,
        stamped: bool,
        review_status: str = "PENDING",
    ):
        fp = UPLOADS_DIR / file_name
        data = _draw_sample_challan_png(
            file_path=fp,
            title=title,
            challan_no=challan_no,
            truck_no=truck_no,
            material=trip["material"],
            qty_mt=qty_mt,
            date_str=trip["dispatch_date"],
            origin=trip["origin_mine"],
            destination=trip["destination_plant"],
            qr_token=qr_token,
            stamped=stamped,
        )
        file_hash = sha256_bytes(data)
        extracted = extract_challan_fields(fp, data, file_name, {**trip, "truck_number": truck["registration_number"]}, stage)
        ver = verify_challan(
            extracted=extracted,
            file_sha256=file_hash,
            trip=trip,
            truck=truck,
            stage=stage,
            existing_challans=db.select("challans"),
            qr_records=db.select("qr_registry"),
        )
        return db.insert(
            "challans",
            {
                "trip_id": trip["id"],
                "stage": stage,
                "uploaded_by_id": uploader["id"],
                "file_name": file_name,
                "stored_path": file_name,
                "file_sha256": file_hash,
                "raw_text": extracted["raw_text"],
                "extracted_challan_no": extracted["challan_number"],
                "extracted_truck_no": extracted["truck_number"],
                "extracted_qty_mt": extracted["quantity_mt"],
                "extracted_date": extracted["date"],
                "extracted_destination": extracted["destination"],
                "extracted_material": extracted["material"],
                "extracted_qr_token": extracted["qr_token"],
                "has_received_stamp": extracted["has_received_stamp"],
                "qr_status": ver["qr_status"],
                "duplicate_detected": ver["duplicate_detected"],
                "duplicate_of_id": ver["duplicate_of_id"],
                "assignment_match_score": ver["assignment_match_score"],
                "ocr_confidence": extracted["confidence"],
                "risk_score": ver["risk_score"],
                "ai_verdict": ver["ai_verdict"],
                "anomalies_json": json.dumps(ver["anomalies"]),
                "comparison_json": json.dumps(ver["comparison"]),
                "extraction_engine": extracted["engine"],
                "review_status": review_status,
            },
        )

    attach_sample_challan(tr1, t1, owner_1, "DEPARTURE", "sample_9001_departure.png", "DEPARTURE CHALLAN", "CHL-2026-9001", "OD-09-AB-4421", 25.40, "QR-I3MS-9001A", False, "APPROVED")
    attach_sample_challan(tr1, t1, owner_1, "RECEIVED_STAMPED", "sample_9001_received.png", "RECEIVED STAMPED CHALLAN", "CHL-2026-9001", "OD-09-AB-4421", 25.32, "QR-I3MS-9001A", True, "APPROVED")
    attach_sample_challan(tr2, t2, owner_1, "RECEIVED_STAMPED", "sample_9002_received.png", "RECEIVED STAMPED CHALLAN", "CHL-2026-9002", "OD-05-CD-8832", 30.88, "QR-I3MS-9002B", True, "APPROVED")
    # Shortage + bad truck number on TRP-1003 to showcase AI Flagging!
    attach_sample_challan(tr3, t3, owner_2, "RECEIVED_STAMPED", "sample_9003_flagged.png", "RECEIVED STAMPED CHALLAN", "CHL-2026-9003", "JH-05-XY-9999", 21.30, "QR-I3MS-9003C", True, "PENDING")
    attach_sample_challan(tr4, t4, owner_2, "DEPARTURE", "sample_9004_departure.png", "DEPARTURE CHALLAN", "CHL-2026-9004", "OD-14-EF-7710", 26.50, "QR-I3MS-9004D", False, "PENDING")

    # 6. Extra standalone downloadable sample challan for live AI upload testing (clean valid challan for TRP-1005)
    _draw_sample_challan_png(
        UPLOADS_DIR / "test_upload_valid_9005.png",
        "DEPARTURE CHALLAN",
        "CHL-2026-9005",
        "OD-09-AB-4421",
        "Bauxite Ore",
        25.00,
        "2026-12-25",
        "Panchpatmali Mine",
        "Paradeep Steel Plant (Gate-2)",
        "QR-I3MS-9005E",
        True,
    )

    # 7. Payments (Simulated NEFT/IMPS workflow)
    db.insert(
        "payments",
        {
            "trip_id": tr1["id"],
            "owner_id": owner_1["id"],
            "payable_qty_mt": 25.32,
            "rate_per_mt": 480.0,
            "gross_amount": round(25.32 * 480.0, 2),
            "deductions": 0.0,
            "net_amount": round(25.32 * 480.0, 2),
            "status": "PAID",
            "payment_mode": "SIMULATED_IMPS",
            "reference_no": "SIMUTR202612214821",
            "bank_account_masked": "XXXX-XXXX-4821",
            "notes": "Settled automatically after AI & plant verification.",
            "approved_at": "2026-12-21T09:20:00+00:00",
            "paid_at": "2026-12-21T09:22:00+00:00",
        },
    )
    db.insert(
        "payments",
        {
            "trip_id": tr2["id"],
            "owner_id": owner_1["id"],
            "payable_qty_mt": 30.88,
            "rate_per_mt": 460.0,
            "gross_amount": round(30.88 * 460.0, 2),
            "deductions": 0.0,
            "net_amount": round(30.88 * 460.0, 2),
            "status": "PENDING",
            "payment_mode": "SIMULATED_IMPS",
            "reference_no": None,
            "bank_account_masked": "XXXX-XXXX-4821",
            "notes": "Verified delivery awaiting simulated payout.",
        },
    )

    # 8. Discrepancy
    db.insert(
        "discrepancies",
        {
            "trip_id": tr3["id"],
            "reported_by_id": plant_2["id"],
            "category": "SHORTAGE",
            "severity": "HIGH",
            "description": "Weighbridge recorded 21.30 MT against 24.00 MT dispatched (-2.70 MT / -11.3% shortage). AI also flagged truck plate mismatch on uploaded challan.",
            "status": "OPEN",
        },
    )

    # 9. Activity logs
    logs = [
        (mining_co["name"], "mining_company", "TRIP_ASSIGNED", "Assigned OD-09-AB-4421 (TRP-1005) for Bauxite Ore dispatch to Paradeep Steel Plant.", tr5["id"]),
        (plant_1["name"], "plant", "TRUCK_ARRIVED", "Gate-in confirmed for JH/OD fleet truck OD-14-EF-7710 on TRP-1004.", tr4["id"]),
        (plant_2["name"], "plant", "DISCREPANCY_REPORTED", "Flagged 2.70 MT coal shortage on TRP-1003 (JH-05-XY-1904).", tr3["id"]),
        (owner_1["name"], "truck_owner", "CHALLAN_AI_VERIFIED", "Uploaded received stamped challan for TRP-1002 — AI Verdict: AUTO_CLEAR.", tr2["id"]),
        (mining_co["name"], "mining_company", "PAYMENT_SETTLED", "Simulated IMPS payout ₹12,153.60 completed for TRP-1001 (Ref: SIMUTR202612214821).", tr1["id"]),
    ]
    for actor, role, action, summary, tid in logs:
        db.insert(
            "activity_logs",
            {"actor_name": actor, "actor_role": role, "action": action, "summary": summary, "trip_id": tid},
        )
    ensure_demo_drivers()
    ensure_dual_challan_sample()
