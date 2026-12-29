import csv
import io
import json
import random
import re
import string
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel

from ai_verifier import (
    compute_trip_decision,
    extract_challan_fields,
    reconcile_dual_challans,
    sha256_bytes,
    verify_challan,
)
from auth import (
    create_session,
    extract_bearer_token,
    hash_password,
    require_role,
    require_user,
    revoke_token,
    sanitize_user,
    verify_password,
)
from config import CORS_ORIGINS, GEMINI_MODEL, UPLOADS_DIR, is_gemini_configured, is_supabase_configured
from database import db, utcnow_iso
from seed import seed_if_empty

app = FastAPI(
    title="MineLedger API",
    description="Mining Challan Verification, Dispatch Management & Simulated Payment Platform (FastAPI + Supabase + Gemini Vision)",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS + ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    origin = request.headers.get("origin") or "*"
    print(f"[MineLedger Unhandled Error] {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": f"Server error: {str(exc)}"},
        headers={"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true"},
    )


@app.on_event("startup")
def on_startup():
    seed_if_empty()


# -------------------- Helpers --------------------


def _enrich_challan(c: Dict[str, Any], user_map: Dict[int, Dict[str, Any]], trip_map: Dict[int, Dict[str, Any]]) -> Dict[str, Any]:
    trip = trip_map.get(c["trip_id"])
    uploader = user_map.get(c["uploaded_by_id"])
    return {
        **c,
        "has_received_stamp": bool(c.get("has_received_stamp")),
        "duplicate_detected": bool(c.get("duplicate_detected")),
        "trip_code": trip["trip_code"] if trip else None,
        "uploaded_by_name": uploader["name"] if uploader else None,
        "file_url": f"/api/files/{c['stored_path']}",
        "anomalies": json.loads(c.get("anomalies_json") or "[]"),
        "comparison": json.loads(c.get("comparison_json") or "{}"),
    }


def _enrich_state(current_user: Dict[str, Any]) -> Dict[str, Any]:
    role = current_user["role"]
    uid = current_user["id"]

    users = [sanitize_user(u) for u in db.select("users", order_by="id")]
    trucks = db.select("trucks", order_by="id")
    trips = db.select("trips", order_by="id", desc=True)
    challans = db.select("challans", order_by="id", desc=True)
    payments = db.select("payments", order_by="id", desc=True)
    discrepancies = db.select("discrepancies", order_by="id", desc=True)
    qr_registry = db.select("qr_registry", order_by="id")
    logs = db.select("activity_logs", order_by="id", desc=True)[:60]
    try:
        batches = db.select("register_batches", order_by="id", desc=True)
    except Exception:
        batches = []

    user_map = {u["id"]: u for u in users}
    truck_map = {t["id"]: t for t in trucks}
    trip_map = {tr["id"]: tr for tr in trips}

    enriched_trucks = [
        {
            **t,
            "owner_name": user_map.get(t["owner_id"], {}).get("name"),
            "owner_org": user_map.get(t["owner_id"], {}).get("organization"),
        }
        for t in trucks
    ]

    enriched_challans = [_enrich_challan(c, user_map, trip_map) for c in challans]
    challans_by_trip: Dict[int, List[Dict[str, Any]]] = {}
    for ec in enriched_challans:
        challans_by_trip.setdefault(ec["trip_id"], []).append(ec)

    enriched_discs = [
        {
            **d,
            "trip_code": trip_map.get(d["trip_id"], {}).get("trip_code"),
            "truck_number": truck_map.get(trip_map.get(d["trip_id"], {}).get("truck_id", -1), {}).get("registration_number"),
            "reported_by_name": user_map.get(d["reported_by_id"], {}).get("name"),
        }
        for d in discrepancies
    ]
    discs_by_trip: Dict[int, List[Dict[str, Any]]] = {}
    for ed in enriched_discs:
        discs_by_trip.setdefault(ed["trip_id"], []).append(ed)

    enriched_payments = [
        {
            **p,
            "trip_code": trip_map.get(p["trip_id"], {}).get("trip_code"),
            "truck_number": truck_map.get(trip_map.get(p["trip_id"], {}).get("truck_id", -1), {}).get("registration_number"),
            "owner_name": user_map.get(p["owner_id"], {}).get("name"),
            "owner_org": user_map.get(p["owner_id"], {}).get("organization"),
        }
        for p in payments
    ]
    pay_by_trip = {p["trip_id"]: p for p in enriched_payments}

    enriched_trips = []
    for tr in trips:
        truck = truck_map.get(tr["truck_id"], {})
        mc = user_map.get(tr["mining_company_id"], {})
        pl = user_map.get(tr["plant_id"], {})
        ow = user_map.get(truck.get("owner_id", -1), {})
        t_challans = challans_by_trip.get(tr["id"], [])
        transport_chl = next(
            (c for c in t_challans if c.get("doc_type") == "TRANSPORT_CHALLAN" and c.get("stage") == "RECEIVED_STAMPED"),
            next((c for c in t_challans if c.get("doc_type") == "TRANSPORT_CHALLAN"), None),
        )
        weighbridge_sl = next(
            (c for c in t_challans if c.get("doc_type") == "WEIGHBRIDGE_SLIP" or c.get("stage") == "PLANT_DELIVERY"),
            None,
        )
        reconciliation = reconcile_dual_challans(transport_chl, weighbridge_sl)
        decision = compute_trip_decision(transport_chl, weighbridge_sl, reconciliation)
        t_discs = discs_by_trip.get(tr["id"], [])
        qty_var = (
            round(float(tr["received_qty_mt"]) - float(tr["dispatched_qty_mt"]), 2)
            if tr.get("received_qty_mt") is not None
            else None
        )
        payable_qty = float(tr["received_qty_mt"]) if tr.get("received_qty_mt") is not None else float(tr["dispatched_qty_mt"])
        enriched_trips.append(
            {
                **tr,
                "truck_number": truck.get("registration_number"),
                "truck_capacity_mt": truck.get("capacity_mt"),
                "owner_id": truck.get("owner_id"),
                "owner_name": ow.get("name"),
                "owner_org": ow.get("organization"),
                "mining_company_name": mc.get("organization"),
                "plant_name": pl.get("organization"),
                "quantity_variance_mt": qty_var,
                "expected_amount": round(payable_qty * float(tr["rate_per_mt"]), 2),
                "challans": t_challans,
                "transport_challan": transport_chl,
                "weighbridge_slip": weighbridge_sl,
                "reconciliation": reconciliation,
                "decision": decision,
                "challan_count": len(t_challans),
                "discrepancies": t_discs,
                "open_discrepancies": sum(1 for d in t_discs if d["status"] == "OPEN"),
                "payment": pay_by_trip.get(tr["id"]),
                "max_risk_score": max((c["risk_score"] for c in t_challans), default=0),
                "has_flagged_challan": any(c["ai_verdict"] == "FLAGGED" for c in t_challans),
            }
        )

    enriched_trips_by_id = {t["id"]: t for t in enriched_trips}
    enriched_batches = []
    for b in batches:
        b_trip_ids = json.loads(b.get("trip_ids_json") or "[]")
        b_trips = [enriched_trips_by_id[tid] for tid in b_trip_ids if tid in enriched_trips_by_id]
        b_gross_mt = round(
            sum(
                float(
                    (t.get("transport_challan") or {}).get("gross_wt_mt")
                    or (t.get("weighbridge_slip") or {}).get("gross_wt_mt")
                    or t.get("dispatched_qty_mt")
                    or 0
                )
                for t in b_trips
            ),
            3,
        )
        b_payable_mt = round(
            sum(
                float(
                    (t.get("weighbridge_slip") or {}).get("net_wt_mt")
                    or (t.get("transport_challan") or {}).get("net_wt_mt")
                    or t.get("received_qty_mt")
                    or (t.get("transport_challan") or {}).get("gross_wt_mt")
                    or t.get("dispatched_qty_mt")
                    or 0
                )
                for t in b_trips
            ),
            3,
        )
        b_gross_amt = round(
            sum(
                float((t.get("payment") or {}).get("gross_amount") or 0)
                if t.get("payment")
                else float(
                    (t.get("weighbridge_slip") or {}).get("net_wt_mt")
                    or (t.get("transport_challan") or {}).get("net_wt_mt")
                    or t.get("received_qty_mt")
                    or t.get("dispatched_qty_mt")
                    or 0
                )
                * float(t.get("rate_per_mt") or 480.0)
                for t in b_trips
            ),
            2,
        )
        b_deductions = round(sum(float((t.get("payment") or {}).get("deductions") or 0) for t in b_trips), 2)
        b_net_amt = round(max(0.0, b_gross_amt - b_deductions), 2)
        b_avg_rate = round(b_gross_amt / b_payable_mt, 2) if b_payable_mt > 0 else 480.0
        paid_payment = next(
            (t.get("payment") for t in b_trips if t.get("payment") and t["payment"].get("status") == "PAID"),
            None,
        )
        flagged_cnt = sum(1 for t in b_trips if t.get("has_flagged_challan"))
        dup_cnt = sum(
            1
            for t in b_trips
            if any(c.get("duplicate_detected") for c in (t.get("challans") or []))
        )
        enriched_batches.append(
            {
                **b,
                "trip_ids": b_trip_ids,
                "owner_name": user_map.get(b["owner_id"], {}).get("name"),
                "owner_org": user_map.get(b["owner_id"], {}).get("organization"),
                "depositor_name": user_map.get(b["depositor_id"], {}).get("name"),
                "depositor_org": user_map.get(b["depositor_id"], {}).get("organization"),
                "billing": {
                    "trip_count": len(b_trips),
                    "total_gross_mt": b_gross_mt,
                    "total_payable_mt": b_payable_mt,
                    "avg_rate_per_mt": b_avg_rate,
                    "gross_amount": b_gross_amt,
                    "deductions": b_deductions,
                    "net_amount": b_net_amt,
                    "flagged_count": flagged_cnt,
                    "duplicate_count": dup_cnt,
                    "payment_status": "PAID" if b.get("status") == "PAID" else "PENDING",
                    "reference_no": paid_payment.get("reference_no") if paid_payment else None,
                    "payment_mode": paid_payment.get("payment_mode") if paid_payment else "SIMULATED_IMPS",
                    "bank_account_masked": paid_payment.get("bank_account_masked") if paid_payment else "XXXX-XXXX-4821",
                    "paid_at": paid_payment.get("paid_at") if paid_payment else b.get("reviewed_at"),
                },
            }
        )

    # ---- Strict role-based data scoping ----
    if role == "truck_driver":
        owner_orgs = {current_user.get("organization", "").strip().lower()}
        scoped_trucks = [
            t for t in enriched_trucks if (t.get("owner_org") or "").strip().lower() in owner_orgs
        ]
        scoped_challans = [c for c in enriched_challans if c["uploaded_by_id"] == uid]
        scoped_trips = []
        scoped_payments = []
        scoped_discs = []
        scoped_logs = [l for l in logs if l.get("actor_name") == current_user["name"]]
        scoped_batches = []
        scoped_qr = []
        scoped_users = [sanitize_user(current_user)]
    elif role == "truck_owner":
        scoped_trucks = [t for t in enriched_trucks if t["owner_id"] == uid]
        scoped_trips = [t for t in enriched_trips if t["owner_id"] == uid]
        trip_ids = {t["id"] for t in scoped_trips}
        scoped_challans = [c for c in enriched_challans if c["trip_id"] in trip_ids]
        scoped_payments = [p for p in enriched_payments if p["owner_id"] == uid]
        scoped_discs = [d for d in enriched_discs if d["trip_id"] in trip_ids]
        scoped_logs = [l for l in logs if l.get("trip_id") in trip_ids or l.get("actor_name") == current_user["name"]]
        scoped_batches = [b for b in enriched_batches if b["owner_id"] == uid]
        scoped_qr = []
        scoped_users = [sanitize_user(current_user)]
    elif role == "plant":
        scoped_trips = [t for t in enriched_trips if t["plant_id"] == uid]
        trip_ids = {t["id"] for t in scoped_trips}
        # Strip commercial payment/rate details for plant receiving role
        sanitized_plant_trips = []
        for t in scoped_trips:
            copy_t = dict(t)
            copy_t.pop("payment", None)
            copy_t.pop("expected_amount", None)
            copy_t.pop("rate_per_mt", None)
            sanitized_plant_trips.append(copy_t)
        scoped_trips = sanitized_plant_trips
        scoped_trucks = []
        scoped_challans = [c for c in enriched_challans if c["trip_id"] in trip_ids]
        scoped_payments = []
        scoped_discs = [d for d in enriched_discs if d["trip_id"] in trip_ids]
        scoped_logs = [l for l in logs if l.get("trip_id") in trip_ids]
        scoped_batches = []
        scoped_qr = []
        scoped_users = [sanitize_user(current_user)]
    else:
        # Depositor (mining_company) ONLY sees trips & challans that a Truck Owner
        # has explicitly granted permission & sent via register_batches.
        scoped_batches = [b for b in enriched_batches if b["depositor_id"] == uid]
        shared_trip_ids = set()
        for b in scoped_batches:
            shared_trip_ids.update(b["trip_ids"])
        scoped_trips = [t for t in enriched_trips if t["id"] in shared_trip_ids]
        scoped_trucks = enriched_trucks
        scoped_challans = [c for c in enriched_challans if c["trip_id"] in shared_trip_ids]
        scoped_payments = [p for p in enriched_payments if p["trip_id"] in shared_trip_ids]
        scoped_discs = [d for d in enriched_discs if d["trip_id"] in shared_trip_ids]
        scoped_logs = [l for l in logs if l.get("trip_id") in shared_trip_ids or l.get("action") in ("REGISTER_SENT_TO_DEPOSITOR", "REGISTER_BATCH_REVIEWED")]
        scoped_qr = qr_registry
        scoped_users = [u for u in users if u["role"] in ("plant", "truck_owner") or u["id"] == uid]

    # Also collect which trip_ids are already sent in a batch for this owner
    if role == "truck_owner":
        sent_ids = set()
        for b in scoped_batches:
            sent_ids.update(b["trip_ids"])
        for t in scoped_trips:
            t["shared_with_depositor"] = t["id"] in sent_ids
    else:
        for t in scoped_trips:
            t["shared_with_depositor"] = True

    driver_uploads = [
        c
        for c in scoped_challans
        if c.get("review_status") == "DRIVER_UPLOADED"
        or c.get("extraction_engine") in ("Pending Owner AI Scan", "PENDING_OWNER_SCAN")
    ]
    # Never include unscanned "Pending AI Scan" placeholders in the Register, exports, or billing stats
    if role == "truck_owner":
        pending_trip_ids = {c["trip_id"] for c in driver_uploads}
        scoped_trips = [
            t
            for t in scoped_trips
            if t["id"] not in pending_trip_ids
            and (t.get("expected_challan_no") or "").upper() != "PENDING"
            and (t.get("origin_mine") or "") != "Pending AI Scan"
            and (t.get("destination_plant") or "") != "Pending AI Scan"
        ]

    # List owner's driver accounts
    owner_drivers = []
    if role == "truck_owner":
        my_org = (current_user.get("organization") or "").strip().lower()
        owner_drivers = [
            u for u in users if u.get("role") == "truck_driver" and (u.get("organization") or "").strip().lower() == my_org
        ]

    stats = {
        "total_trips": len(scoped_trips),
        "active_trips": sum(1 for t in scoped_trips if t["status"] in ("ASSIGNED", "IN_TRANSIT", "ARRIVED_PLANT", "UNLOADED")),
        "verified_trips": sum(1 for t in scoped_trips if t["status"] in ("VERIFIED", "PAID")),
        "discrepancy_count": sum(1 for d in scoped_discs if d["status"] == "OPEN"),
        "flagged_challans": sum(1 for c in scoped_challans if c["ai_verdict"] == "FLAGGED"),
        "duplicate_challans": sum(1 for c in scoped_challans if c["duplicate_detected"]),
        "total_dispatched_mt": round(sum(float(t["dispatched_qty_mt"]) for t in scoped_trips), 2),
        "total_paid": round(sum(float(p["net_amount"]) for p in scoped_payments if p["status"] == "PAID"), 2),
        "total_pending": round(sum(float(p["net_amount"]) for p in scoped_payments if p["status"] != "PAID"), 2),
        "total_trucks": len(scoped_trucks),
    }

    return {
        "user": sanitize_user(current_user),
        "system": {
            "database_mode": "supabase" if is_supabase_configured() else "sqlite_local",
            "ai_engine": f"Gemini Vision API ({GEMINI_MODEL})" if is_gemini_configured() else "Built-in OCR Demo Fallback",
            "gemini_live": is_gemini_configured(),
            "payment_mode": "Simulated IMPS/NEFT Workflow",
        },
        "stats": stats,
        "users": scoped_users,
        "trucks": scoped_trucks,
        "trips": scoped_trips,
        "challans": scoped_challans,
        "driver_uploads": driver_uploads,
        "drivers": owner_drivers,
        "payments": scoped_payments,
        "discrepancies": scoped_discs,
        "batches": scoped_batches,
        "qr_registry": scoped_qr,
        "activity_logs": scoped_logs,
    }


def _log(actor_name: str, actor_role: str, action: str, summary: str, trip_id: Optional[int] = None):
    db.insert(
        "activity_logs",
        {
            "actor_name": actor_name,
            "actor_role": actor_role,
            "action": action,
            "summary": summary,
            "trip_id": trip_id,
        },
    )


def _safe_filename(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", name or "challan.png")


def _gen_utr() -> str:
    suffix = "".join(random.choices(string.digits, k=8))
    return f"SIMUTR2026{suffix}"


# -------------------- Pydantic Models --------------------


class LoginPayload(BaseModel):
    email: str
    password: str


class RegisterPayload(BaseModel):
    name: str
    email: str
    password: str
    role: str  # mining_company | truck_owner | plant
    organization: str
    phone: Optional[str] = None


class TruckCreate(BaseModel):
    registration_number: str
    driver_name: str
    driver_phone: Optional[str] = None
    vehicle_type: str = "12-Wheeler Tipper"
    capacity_mt: float = 26.0
    permit_number: Optional[str] = None


class TripCreate(BaseModel):
    plant_id: Optional[int] = None
    truck_id: int
    driver_name: Optional[str] = None
    material: str
    origin_mine: str
    destination_plant: str = "Paradeep Steel Plant (Gate-2)"
    expected_challan_no: Optional[str] = None
    dispatched_qty_mt: float
    rate_per_mt: float = 480.0
    dispatch_date: Optional[str] = None
    notes: Optional[str] = None


class UnloadPayload(BaseModel):
    received_qty_mt: float
    notes: Optional[str] = None


class DiscrepancyCreate(BaseModel):
    category: str = "SHORTAGE"
    severity: str = "HIGH"
    description: str


class DiscrepancyResolve(BaseModel):
    resolution_notes: str = "Verified and resolved by mining company."


class ReviewChallanPayload(BaseModel):
    status: str  # APPROVED | REJECTED


class QrRegistryCreate(BaseModel):
    qr_token: str
    challan_number: str
    truck_number: str
    material: str = "Iron Ore Fines"
    authorized_qty_mt: float = 25.0
    origin_mine: str = "Joda East Pit-3"
    destination_plant: str = "Paradeep Steel Plant (Gate-2)"
    issued_date: Optional[str] = None
    authority: str = "State Mining Directorate (Demo Auth)"


class BatchSubmitPayload(BaseModel):
    trip_ids: Optional[List[int]] = None
    notes: Optional[str] = None


class BatchReviewPayload(BaseModel):
    status: str = "REVIEWED"  # REVIEWED | PAID


class BatchPayPayload(BaseModel):
    rate_per_mt: Optional[float] = None
    deductions: float = 0.0
    payment_mode: str = "SIMULATED_IMPS"
    bank_account_masked: str = "XXXX-XXXX-4821"
    notes: Optional[str] = None


class BulkRatePayload(BaseModel):
    rate_per_mt: float


class TripUpdatePayload(BaseModel):
    dispatch_date: Optional[str] = None
    expected_challan_no: Optional[str] = None
    truck_id: Optional[int] = None
    origin_mine: Optional[str] = None
    destination_plant: Optional[str] = None
    gross_wt_mt: Optional[float] = None
    net_wt_mt: Optional[float] = None
    rate_per_mt: Optional[float] = None
    payment_status: Optional[str] = None  # PENDING | PAID


class DriverCreatePayload(BaseModel):
    name: str
    email: str
    password: str
    phone: Optional[str] = None


class PaymentActionPayload(BaseModel):
    deductions: float = 0.0
    payment_mode: str = "SIMULATED_IMPS"
    bank_account_masked: str = "XXXX-XXXX-4821"
    notes: Optional[str] = None


# -------------------- Auth Routes --------------------


@app.post("/api/auth/login")
def login(payload: LoginPayload):
    email = payload.email.strip().lower()
    user = db.get_one("users", {"email": email})
    if not user or not verify_password(payload.password, user.get("password_hash")):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_session(user["id"])
    return {"token": token, "user": sanitize_user(user)}


@app.post("/api/auth/register")
def register(payload: RegisterPayload):
    email = payload.email.strip().lower()
    if payload.role not in ("mining_company", "truck_owner", "truck_driver"):
        raise HTTPException(status_code=400, detail="Role must be truck_driver, truck_owner, or mining_company.")
    if len(payload.password) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")
    if db.get_one("users", {"email": email}):
        raise HTTPException(status_code=400, detail="An account with this email already exists.")
    user = db.insert(
        "users",
        {
            "name": payload.name.strip(),
            "email": email,
            "role": payload.role,
            "organization": payload.organization.strip(),
            "phone": payload.phone,
            "password_hash": hash_password(payload.password),
        },
    )
    token = create_session(user["id"])
    _log(user["name"], user["role"], "ACCOUNT_CREATED", f"New {payload.role} account registered: {user['organization']}.")
    return {"token": token, "user": sanitize_user(user)}


@app.get("/api/auth/me")
def me(authorization: Optional[str] = Header(default=None)):
    user = require_user(authorization)
    return {"user": sanitize_user(user)}


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(default=None)):
    token = extract_bearer_token(authorization)
    revoke_token(token)
    return {"ok": True}


# -------------------- Core Routes --------------------


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "MineLedger FastAPI",
        "database_mode": "supabase" if is_supabase_configured() else "sqlite_local",
        "gemini_live": is_gemini_configured(),
        "ai_model": GEMINI_MODEL if is_gemini_configured() else "demo_ocr_fallback",
    }


@app.get("/api/bootstrap")
def bootstrap(authorization: Optional[str] = Header(default=None)):
    user = require_user(authorization)
    return _enrich_state(user)


@app.get("/api/trips/search")
def search_trips(q: str = Query(default=""), authorization: Optional[str] = Header(default=None)):
    """Server-side role-scoped database search across trips and extracted challan fields."""
    user = require_user(authorization)
    state = _enrich_state(user)
    term = q.strip().lower()
    if not term:
        return {"query": q, "count": len(state["trips"]), "trips": state["trips"]}

    matches = []
    for t in state["trips"]:
        tc = t.get("transport_challan") or {}
        wb = t.get("weighbridge_slip") or {}
        haystack = " ".join(
            str(v)
            for v in [
                t.get("trip_code"),
                t.get("dispatch_date"),
                t.get("truck_number"),
                t.get("owner_name"),
                t.get("owner_org"),
                t.get("driver_name"),
                t.get("material"),
                t.get("origin_mine"),
                t.get("destination_plant"),
                t.get("expected_challan_no"),
                tc.get("extracted_challan_no"),
                tc.get("pass_no"),
                tc.get("permit_no"),
                wb.get("pass_no"),
                wb.get("gate_entry_no"),
                wb.get("po_no"),
                wb.get("hsn_code"),
            ]
            if v
        ).lower()
        if term in haystack:
            matches.append(t)

    return {"query": q, "count": len(matches), "trips": matches}


@app.post("/api/trucks")
def create_truck(payload: TruckCreate, authorization: Optional[str] = Header(default=None)):
    owner = require_user(authorization)
    require_role(owner, "truck_owner")
    plate = payload.registration_number.strip().upper()
    if db.get_one("trucks", {"registration_number": plate}):
        raise HTTPException(status_code=400, detail=f"Truck {plate} is already registered.")
    truck = db.insert(
        "trucks",
        {
            "registration_number": plate,
            "owner_id": owner["id"],
            "driver_name": payload.driver_name.strip(),
            "driver_phone": payload.driver_phone,
            "vehicle_type": payload.vehicle_type,
            "capacity_mt": float(payload.capacity_mt),
            "permit_number": payload.permit_number or f"PER-{random.randint(1000,9999)}",
            "status": "AVAILABLE",
        },
    )
    _log(owner["name"], owner["role"], "TRUCK_REGISTERED", f"Registered truck {plate} ({payload.capacity_mt} MT capacity).")
    return truck


@app.post("/api/trips")
def create_trip(payload: TripCreate, authorization: Optional[str] = Header(default=None)):
    mc = require_user(authorization)
    require_role(mc, "mining_company")
    truck = db.get_one("trucks", {"id": payload.truck_id})
    if not truck:
        raise HTTPException(status_code=404, detail="Truck not found.")
    plant = db.get_one("users", {"id": payload.plant_id}) if payload.plant_id else None
    if not plant:
        plant_users = db.select("users", {"role": "plant"})
        plant = plant_users[0] if plant_users else mc

    count = db.count("trips")
    trip_code = f"TRP-{1001 + count}"
    expected_chl = payload.expected_challan_no or f"CHL-2026-{9001 + count}"
    dispatch_date = payload.dispatch_date or utcnow_iso()[:10]

    trip = db.insert(
        "trips",
        {
            "trip_code": trip_code,
            "mining_company_id": mc["id"],
            "plant_id": plant["id"],
            "truck_id": payload.truck_id,
            "driver_name": payload.driver_name or truck["driver_name"],
            "material": payload.material,
            "origin_mine": payload.origin_mine,
            "destination_plant": payload.destination_plant.strip() if payload.destination_plant else plant["organization"],
            "expected_challan_no": expected_chl,
            "dispatched_qty_mt": float(payload.dispatched_qty_mt),
            "rate_per_mt": float(payload.rate_per_mt),
            "status": "ASSIGNED",
            "dispatch_date": dispatch_date,
            "notes": payload.notes or "",
        },
    )
    db.update("trucks", truck["id"], {"status": "ON_TRIP"})
    _log(
        mc["name"],
        "mining_company",
        "TRIP_ASSIGNED",
        f"Assigned {truck['registration_number']} ({trip_code}) for {payload.dispatched_qty_mt:.2f} MT {payload.material} to {trip['destination_plant']}.",
        trip["id"],
    )
    return trip


@app.post("/api/trips/{trip_id}/plant/arrive")
def plant_confirm_arrival(trip_id: int, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "plant")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip or trip["plant_id"] != actor["id"]:
        raise HTTPException(status_code=404, detail="Trip not found for your plant.")
    updated = db.update("trips", trip_id, {"status": "ARRIVED_PLANT", "arrived_at": utcnow_iso()})
    _log(actor["name"], "plant", "TRUCK_ARRIVED", f"Confirmed gate-in arrival for trip {trip['trip_code']}.", trip_id)
    return updated


@app.post("/api/trips/{trip_id}/plant/unload")
def plant_confirm_unload(trip_id: int, payload: UnloadPayload, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "plant")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip or trip["plant_id"] != actor["id"]:
        raise HTTPException(status_code=404, detail="Trip not found for your plant.")
    dispatched = float(trip["dispatched_qty_mt"])
    received = float(payload.received_qty_mt)
    variance = round(received - dispatched, 2)
    variance_pct = round((variance / dispatched) * 100, 1) if dispatched > 0 else 0.0

    new_status = "DISCREPANCY" if abs(variance_pct) > 5.0 else "UNLOADED"
    updated = db.update(
        "trips",
        trip_id,
        {
            "received_qty_mt": received,
            "status": new_status,
            "unloaded_at": utcnow_iso(),
            "notes": payload.notes or trip.get("notes") or "",
        },
    )
    db.update("trucks", trip["truck_id"], {"status": "AVAILABLE"})

    if new_status == "DISCREPANCY":
        db.insert(
            "discrepancies",
            {
                "trip_id": trip_id,
                "reported_by_id": actor["id"],
                "category": "SHORTAGE" if variance < 0 else "OVERAGE",
                "severity": "HIGH" if abs(variance_pct) > 8.0 else "MEDIUM",
                "description": f"Auto-flagged weighbridge variance: {received:.2f} MT received vs {dispatched:.2f} MT dispatched ({variance:+.2f} MT / {variance_pct:+.1f}%).",
                "status": "OPEN",
            },
        )
        _log(actor["name"], "plant", "DISCREPANCY_AUTO_FLAGGED", f"Unloading variance on {trip['trip_code']}: {variance:+.2f} MT ({variance_pct:+.1f}%).", trip_id)
    else:
        _log(actor["name"], "plant", "UNLOADING_CONFIRMED", f"Unloading confirmed for {trip['trip_code']} — {received:.2f} MT received.", trip_id)

    return {"trip": updated, "variance_mt": variance, "variance_pct": variance_pct}


@app.post("/api/trips/{trip_id}/discrepancy")
def report_discrepancy(trip_id: int, payload: DiscrepancyCreate, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "plant")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip or trip["plant_id"] != actor["id"]:
        raise HTTPException(status_code=404, detail="Trip not found for your plant.")
    disc = db.insert(
        "discrepancies",
        {
            "trip_id": trip_id,
            "reported_by_id": actor["id"],
            "category": payload.category,
            "severity": payload.severity,
            "description": payload.description,
            "status": "OPEN",
        },
    )
    db.update("trips", trip_id, {"status": "DISCREPANCY"})
    _log(actor["name"], "plant", "DISCREPANCY_REPORTED", f"{payload.category} discrepancy reported on {trip['trip_code']}: {payload.description[:80]}", trip_id)
    return disc


@app.post("/api/discrepancies/{disc_id}/resolve")
def resolve_discrepancy(disc_id: int, payload: DiscrepancyResolve, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "mining_company")
    disc = db.get_one("discrepancies", {"id": disc_id})
    if not disc:
        raise HTTPException(status_code=404, detail="Discrepancy not found.")
    updated = db.update(
        "discrepancies",
        disc_id,
        {"status": "RESOLVED", "resolution_notes": payload.resolution_notes, "resolved_at": utcnow_iso()},
    )
    remaining = [d for d in db.select("discrepancies", {"trip_id": disc["trip_id"]}) if d["status"] == "OPEN"]
    if not remaining:
        trip = db.get_one("trips", {"id": disc["trip_id"]})
        if trip and trip["status"] == "DISCREPANCY":
            db.update("trips", trip["id"], {"status": "UNLOADED" if trip.get("received_qty_mt") else "ARRIVED_PLANT"})
    _log(actor["name"], "mining_company", "DISCREPANCY_RESOLVED", f"Resolved discrepancy #{disc_id} on trip #{disc['trip_id']}.", disc["trip_id"])
    return updated


@app.post("/api/trips/{trip_id}/resolve")
def resolve_trip_discrepancy(trip_id: int, authorization: Optional[str] = Header(default=None)):
    """Simple 1-click Resolve button for Depositor after contacting the Truck Owner."""
    actor = require_user(authorization)
    require_role(actor, "mining_company")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found.")
    now = utcnow_iso()
    for d in db.select("discrepancies", {"trip_id": trip_id}):
        if d.get("status") == "OPEN":
            db.update(
                "discrepancies",
                d["id"],
                {
                    "status": "RESOLVED",
                    "resolution_notes": "Resolved after Depositor contacted Truck Owner.",
                    "resolved_at": now,
                },
            )
    new_status = "UNLOADED" if trip.get("status") == "DISCREPANCY" else trip.get("status")
    updated = db.update("trips", trip_id, {"status": new_status})
    _log(
        actor["name"],
        "mining_company",
        "TRIP_DISCREPANCY_RESOLVED",
        f"Marked discrepancy on {trip['trip_code']} as resolved after contacting Truck Owner.",
        trip_id,
    )
    return updated


@app.post("/api/trips/{trip_id}/approve")
def approve_delivery(trip_id: int, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "mining_company")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip or trip["mining_company_id"] != actor["id"]:
        raise HTTPException(status_code=404, detail="Trip not found.")
    truck = db.get_one("trucks", {"id": trip["truck_id"]})
    if not truck:
        raise HTTPException(status_code=404, detail="Truck not found.")

    db.update("trips", trip_id, {"status": "VERIFIED", "verified_at": utcnow_iso()})
    payable_qty = float(trip["received_qty_mt"]) if trip.get("received_qty_mt") is not None else float(trip["dispatched_qty_mt"])
    rate = float(trip["rate_per_mt"])
    gross = round(payable_qty * rate, 2)

    existing_pay = db.get_one("payments", {"trip_id": trip_id})
    if not existing_pay:
        existing_pay = db.insert(
            "payments",
            {
                "trip_id": trip_id,
                "owner_id": truck["owner_id"],
                "payable_qty_mt": payable_qty,
                "rate_per_mt": rate,
                "gross_amount": gross,
                "deductions": 0.0,
                "net_amount": gross,
                "status": "PENDING",
                "payment_mode": "SIMULATED_IMPS",
                "bank_account_masked": "XXXX-XXXX-4821",
                "notes": "Auto-generated after delivery verification.",
            },
        )
    _log(actor["name"], "mining_company", "DELIVERY_APPROVED", f"Approved delivery for {trip['trip_code']} (Payable: ₹{gross:,.2f}).", trip_id)
    return {"trip_id": trip_id, "status": "VERIFIED", "payment": existing_pay}


@app.post("/api/owners/drivers")
def create_driver_account(payload: DriverCreatePayload, authorization: Optional[str] = Header(default=None)):
    """Truck owner creates a login account for one of their truck drivers."""
    owner = require_user(authorization)
    require_role(owner, "truck_owner")
    email = payload.email.strip().lower()
    if db.get_one("users", {"email": email}):
        raise HTTPException(status_code=400, detail="An account with this email already exists.")
    driver = db.insert(
        "users",
        {
            "name": payload.name.strip(),
            "email": email,
            "role": "truck_driver",
            "organization": owner["organization"],
            "phone": payload.phone,
            "password_hash": hash_password(payload.password),
        },
    )
    _log(owner["name"], "truck_owner", "DRIVER_ADDED", f"Added driver login {driver['name']} ({email}).")
    return sanitize_user(driver)


@app.post("/api/driver/upload")
async def driver_upload_challan(
    file: UploadFile = File(...),
    truck_id: Optional[int] = Form(None),
    note: Optional[str] = Form(None),
    authorization: Optional[str] = Header(default=None),
):
    """
    Truck Driver ONLY uploads a photo of a challan.
    No AI runs here — it queues cleanly on the Truck Owner's dashboard
    for the owner to run AI extraction.
    """
    driver = require_user(authorization)
    require_role(driver, "truck_driver")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded photo is empty.")

    file_hash = sha256_bytes(data)
    safe_name = f"drv_{driver['id']}_{file_hash[:8]}_{_safe_filename(file.filename)}"
    fp = UPLOADS_DIR / safe_name
    fp.write_bytes(data)

    # Locate linked truck owner strictly via matching fleet organization
    owners = db.select("users", {"role": "truck_owner"})
    driver_org = (driver.get("organization") or "").strip().lower()
    owner = next(
        (o for o in owners if (o.get("organization") or "").strip().lower() == driver_org),
        None,
    )
    if not owner:
        raise HTTPException(
            status_code=400,
            detail=f"No Truck Owner found for fleet '{driver.get('organization')}'. Please use the exact Fleet Name registered by your Truck Owner.",
        )

    owner_trucks = db.select("trucks", {"owner_id": owner["id"]})
    truck = None
    if truck_id:
        truck = next((t for t in owner_trucks if t["id"] == truck_id), None)
    if not truck:
        truck = next(
            (t for t in owner_trucks if (t.get("driver_name") or "").strip().lower() == driver["name"].strip().lower()),
            owner_trucks[0] if owner_trucks else None,
        )
    if not truck:
        raise HTTPException(status_code=400, detail="Your Truck Owner needs to add a truck first.")

    depositors = db.select("users", {"role": "mining_company"})
    depositor = depositors[0] if depositors else owner
    plants = db.select("users", {"role": "plant"})
    plant_ref = plants[0] if plants else depositor

    base_code = f"TRP-{1001 + db.count('trips')}"
    trip_code = base_code
    if db.get_one("trips", {"trip_code": trip_code}):
        trip_code = f"{base_code}-{random.randint(10, 99)}"

    trip = db.insert(
        "trips",
        {
            "trip_code": trip_code,
            "mining_company_id": depositor["id"],
            "plant_id": plant_ref["id"],
            "truck_id": truck["id"],
            "driver_name": driver["name"],
            "material": "Pending AI Scan",
            "origin_mine": "Pending AI Scan",
            "destination_plant": "Pending AI Scan",
            "expected_challan_no": "PENDING",
            "dispatched_qty_mt": 0.0,
            "received_qty_mt": 0.0,
            "rate_per_mt": 480.0,
            "status": "ASSIGNED",
            "dispatch_date": utcnow_iso()[:10],
            "notes": f"Uploaded by driver {driver['name']}" + (f" — {note.strip()}" if note and note.strip() else ""),
        },
    )

    chl = db.insert(
        "challans",
        {
            "trip_id": trip["id"],
            "stage": "RECEIVED_STAMPED",
            "uploaded_by_id": driver["id"],
            "file_name": file.filename or safe_name,
            "stored_path": safe_name,
            "file_sha256": file_hash,
            "raw_text": note.strip() if note else "",
            "doc_type": "TRANSPORT_CHALLAN",
            "qr_status": "NOT_PRESENT",
            "duplicate_detected": False,
            "assignment_match_score": 0,
            "ocr_confidence": 0.0,
            "risk_score": 0,
            "ai_verdict": "AUTO_CLEAR",
            "anomalies_json": "[]",
            "comparison_json": "{}",
            "extraction_engine": "PENDING_OWNER_SCAN",
            "review_status": "PENDING",
        },
    )

    _log(driver["name"], "truck_driver", "DRIVER_PHOTO_UPLOADED", f"Uploaded challan photo '{file.filename}' for {truck['registration_number']}.", trip["id"])
    return {
        "id": chl["id"],
        "trip_id": trip["id"],
        "trip_code": trip["trip_code"],
        "file_name": chl["file_name"],
        "file_url": f"/api/files/{safe_name}",
        "truck_number": truck["registration_number"],
        "status": "PENDING_OWNER_SCAN",
    }


@app.post("/api/challans/{challan_id}/extract")
def owner_extract_challan(challan_id: int, authorization: Optional[str] = Header(default=None)):
    """
    Truck Owner triggers AI OCR extraction on a photo uploaded by their driver.
    Reads Date of Delivery, From, To, Trip/Challan No., Gross Wt (MT), Net Wt (MT), Truck No.
    and saves them into the owner's Digital Register & billing database.
    """
    owner = require_user(authorization)
    require_role(owner, "truck_owner")

    chl = db.get_one("challans", {"id": challan_id})
    if not chl:
        raise HTTPException(status_code=404, detail="Challan photo not found.")
    trip = db.get_one("trips", {"id": chl["trip_id"]})
    truck = db.get_one("trucks", {"id": trip["truck_id"]}) if trip else None
    if not trip or not truck or truck["owner_id"] != owner["id"]:
        raise HTTPException(status_code=403, detail="Not authorized to scan this challan.")

    fp = UPLOADS_DIR / Path(chl["stored_path"]).name
    if not fp.exists():
        raise HTTPException(status_code=404, detail="Stored challan image file not found.")
    data = fp.read_bytes()

    fallback_trip = {
        "trip_code": trip["trip_code"],
        "truck_number": truck["registration_number"],
        "expected_challan_no": f"CHL-{trip['trip_code'].replace('TRP-', '')}",
        "dispatched_qty_mt": 25.0,
        "dispatch_date": trip.get("dispatch_date") or utcnow_iso()[:10],
        "origin_mine": "Mine Origin",
        "destination_plant": "Destination Plant",
        "material": "Mineral Ore",
    }

    extracted = extract_challan_fields(
        file_path=fp,
        file_bytes=data,
        file_name=chl["file_name"],
        trip=fallback_trip,
        stage="RECEIVED_STAMPED",
    )

    delivery_date = extracted.get("date") or trip.get("dispatch_date") or utcnow_iso()[:10]
    origin_place = extracted.get("origin") or "Mine Origin"
    dest_place = extracted.get("destination") or "Destination Plant"
    ext_trip_no = (
        extracted.get("trip_number")
        or extracted.get("challan_number")
        or extracted.get("pass_no")
        or trip["trip_code"]
    )
    gross_wt = extracted.get("gross_wt_mt")
    net_wt = extracted.get("net_wt_mt") or extracted.get("quantity_mt")
    recorded_wt = float(gross_wt if gross_wt is not None else (net_wt if net_wt is not None else 0.0))

    db.update(
        "challans",
        challan_id,
        {
            "raw_text": extracted.get("raw_text") or "",
            "extracted_challan_no": ext_trip_no,
            "extracted_truck_no": extracted.get("truck_number") or truck["registration_number"],
            "extracted_qty_mt": recorded_wt,
            "extracted_date": delivery_date,
            "extracted_destination": dest_place,
            "extracted_material": extracted.get("material") or "Mineral Ore",
            "extracted_qr_token": extracted.get("qr_token"),
            "has_received_stamp": bool(extracted.get("has_received_stamp")),
            "doc_type": extracted.get("doc_type") or "TRANSPORT_CHALLAN",
            "pass_no": extracted.get("pass_no"),
            "permit_no": extracted.get("permit_no"),
            "eway_bill": extracted.get("eway_bill"),
            "transporter_name": extracted.get("transporter_name"),
            "grade": extracted.get("grade"),
            "gross_wt_mt": gross_wt if gross_wt is not None else recorded_wt,
            "tare_wt_mt": extracted.get("tare_wt_mt"),
            "net_wt_mt": net_wt,
            "gate_entry_no": extracted.get("gate_entry_no"),
            "po_no": extracted.get("po_no"),
            "hsn_code": extracted.get("hsn_code"),
            "wb_no": extracted.get("wb_no"),
            "ocr_confidence": float(extracted.get("confidence") or 0.92),
            "extraction_engine": extracted.get("engine") or "Gemini Vision API",
            "review_status": "APPROVED",
        },
    )

    db.update(
        "trips",
        trip["id"],
        {
            "material": extracted.get("material") or "Mineral Ore",
            "origin_mine": origin_place,
            "destination_plant": dest_place,
            "expected_challan_no": ext_trip_no,
            "dispatched_qty_mt": recorded_wt,
            "received_qty_mt": float(net_wt) if net_wt is not None else recorded_wt,
            "status": "UNLOADED",
            "dispatch_date": delivery_date,
            "notes": f"Extracted from driver photo ({chl['file_name']})",
        },
    )

    _log(
        owner["name"],
        "truck_owner",
        "AI_DETAILS_EXTRACTED",
        f"Extracted {ext_trip_no}: {delivery_date} | {origin_place} -> {dest_place} | Gross {recorded_wt:.2f} MT.",
        trip["id"],
    )

    return {
        "challan_id": challan_id,
        "trip_id": trip["id"],
        "trip_code": trip["trip_code"],
        "engine": extracted.get("engine"),
        "extracted_record": {
            "date_of_delivery": delivery_date,
            "origin": origin_place,
            "destination": dest_place,
            "trip_number": ext_trip_no,
            "gross_weight_mt": round(recorded_wt, 3),
            "net_weight_mt": round(float(net_wt), 3) if net_wt is not None else None,
            "truck_number": extracted.get("truck_number") or truck["registration_number"],
        },
    }


@app.post("/api/trips/bulk-rate")
def update_bulk_rate(payload: BulkRatePayload, authorization: Optional[str] = Header(default=None)):
    """Updates rate_per_mt for all trips owned by the logged-in Truck Owner."""
    owner = require_user(authorization)
    require_role(owner, "truck_owner")
    rate = float(payload.rate_per_mt)
    if rate <= 0:
        raise HTTPException(status_code=400, detail="Rate per MT must be greater than zero.")
    owner_truck_ids = {t["id"] for t in db.select("trucks", {"owner_id": owner["id"]})}
    updated = 0
    for tr in db.select("trips"):
        if tr["truck_id"] in owner_truck_ids and tr.get("status") != "PAID":
            db.update("trips", tr["id"], {"rate_per_mt": rate})
            updated += 1
    return {"updated": updated, "rate_per_mt": rate}


@app.patch("/api/trips/{trip_id}")
def update_trip_record(trip_id: int, payload: TripUpdatePayload, authorization: Optional[str] = Header(default=None)):
    """Allows Truck Owner to fix extracted trip fields or toggle payment status (Pending / Paid)."""
    owner = require_user(authorization)
    require_role(owner, "truck_owner")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found.")
    truck = db.get_one("trucks", {"id": trip["truck_id"]})
    if not truck or truck["owner_id"] != owner["id"]:
        raise HTTPException(status_code=403, detail="Not authorized to edit this trip.")

    updates: Dict[str, Any] = {}
    if payload.dispatch_date is not None and payload.dispatch_date.strip():
        updates["dispatch_date"] = payload.dispatch_date.strip()
    if payload.expected_challan_no is not None:
        updates["expected_challan_no"] = payload.expected_challan_no.strip()
    if payload.origin_mine is not None:
        updates["origin_mine"] = payload.origin_mine.strip()
    if payload.destination_plant is not None:
        updates["destination_plant"] = payload.destination_plant.strip()
    if payload.truck_id is not None:
        new_truck = db.get_one("trucks", {"id": payload.truck_id})
        if new_truck and new_truck["owner_id"] == owner["id"]:
            updates["truck_id"] = new_truck["id"]
            updates["driver_name"] = new_truck["driver_name"]
    if payload.gross_wt_mt is not None:
        updates["dispatched_qty_mt"] = float(payload.gross_wt_mt)
    if payload.net_wt_mt is not None:
        updates["received_qty_mt"] = float(payload.net_wt_mt)
    if payload.rate_per_mt is not None and payload.rate_per_mt > 0:
        updates["rate_per_mt"] = float(payload.rate_per_mt)

    if payload.payment_status in ("PENDING", "PAID"):
        updates["status"] = "PAID" if payload.payment_status == "PAID" else "UNLOADED"

    if updates:
        trip = db.update("trips", trip_id, updates) or trip

    # Sync latest linked challan weights/fields so table always reflects owner edits
    t_challans = db.select("challans", {"trip_id": trip_id})
    for c in t_challans:
        c_upd: Dict[str, Any] = {}
        if payload.dispatch_date is not None and payload.dispatch_date.strip():
            c_upd["extracted_date"] = payload.dispatch_date.strip()
        if payload.expected_challan_no is not None:
            c_upd["extracted_challan_no"] = payload.expected_challan_no.strip()
        if payload.destination_plant is not None:
            c_upd["extracted_destination"] = payload.destination_plant.strip()
        if payload.gross_wt_mt is not None:
            c_upd["gross_wt_mt"] = float(payload.gross_wt_mt)
        if payload.net_wt_mt is not None:
            c_upd["net_wt_mt"] = float(payload.net_wt_mt)
            c_upd["extracted_qty_mt"] = float(payload.net_wt_mt)
        if c_upd:
            db.update("challans", c["id"], c_upd)

    # Sync payment record amount & status
    payable_mt = float(trip.get("received_qty_mt") if trip.get("received_qty_mt") is not None else trip.get("dispatched_qty_mt") or 0.0)
    rate = float(trip.get("rate_per_mt") or 480.0)
    gross_amt = round(payable_mt * rate, 2)
    existing_pay = db.get_one("payments", {"trip_id": trip_id})
    target_pay_status = payload.payment_status if payload.payment_status in ("PENDING", "PAID") else ((existing_pay or {}).get("status") or ("PAID" if trip.get("status") == "PAID" else "PENDING"))
    now = utcnow_iso()
    if existing_pay:
        ded = float(existing_pay.get("deductions") or 0.0)
        db.update(
            "payments",
            existing_pay["id"],
            {
                "payable_qty_mt": round(payable_mt, 3),
                "rate_per_mt": rate,
                "gross_amount": gross_amt,
                "net_amount": round(max(0.0, gross_amt - ded), 2),
                "status": target_pay_status,
                "paid_at": (existing_pay.get("paid_at") or now) if target_pay_status == "PAID" else None,
            },
        )
    elif payload.payment_status == "PAID":
        db.insert(
            "payments",
            {
                "trip_id": trip_id,
                "owner_id": owner["id"],
                "payable_qty_mt": round(payable_mt, 3),
                "rate_per_mt": rate,
                "gross_amount": gross_amt,
                "deductions": 0.0,
                "net_amount": gross_amt,
                "status": "PAID",
                "payment_mode": "DIRECT",
                "notes": "Marked paid by Truck Owner.",
                "approved_at": now,
                "paid_at": now,
            },
        )

    _log(owner["name"], "truck_owner", "TRIP_UPDATED", f"Updated trip {trip['trip_code']} (Status: {trip['status']}).", trip_id)
    return trip


@app.delete("/api/trips/{trip_id}")
def delete_trip_record(trip_id: int, authorization: Optional[str] = Header(default=None)):
    """Deletes an accidental or duplicate trip and its linked records."""
    owner = require_user(authorization)
    require_role(owner, "truck_owner")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found.")
    truck = db.get_one("trucks", {"id": trip["truck_id"]})
    if not truck or truck["owner_id"] != owner["id"]:
        raise HTTPException(status_code=403, detail="Not authorized to delete this trip.")

    # Clean up linked uploaded files (never delete shared demo samples)
    for c in db.select("challans", {"trip_id": trip_id}):
        sp = c.get("stored_path") or ""
        if sp and not sp.startswith(("sample_", "test_upload_")):
            fp = UPLOADS_DIR / Path(sp).name
            if fp.exists():
                try:
                    fp.unlink()
                except Exception:
                    pass

    db.delete("activity_logs", {"trip_id": trip_id})
    db.delete("discrepancies", {"trip_id": trip_id})
    db.delete("payments", {"trip_id": trip_id})
    db.delete("challans", {"trip_id": trip_id})
    db.delete("trips", {"id": trip_id})
    return {"deleted": True, "trip_id": trip_id}


@app.delete("/api/challans/{challan_id}")
def delete_challan_photo(challan_id: int, authorization: Optional[str] = Header(default=None)):
    """Deletes an accidental or duplicate challan photo (and its placeholder trip if orphaned)."""
    user = require_user(authorization)
    require_role(user, "truck_owner", "truck_driver")
    chl = db.get_one("challans", {"id": challan_id})
    if not chl:
        raise HTTPException(status_code=404, detail="Challan photo not found.")

    trip = db.get_one("trips", {"id": chl["trip_id"]})
    truck = db.get_one("trucks", {"id": trip["truck_id"]}) if trip else None
    if user["role"] == "truck_driver" and chl["uploaded_by_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="You can only delete your own uploads.")
    if user["role"] == "truck_owner" and (not truck or truck["owner_id"] != user["id"]):
        raise HTTPException(status_code=403, detail="Not authorized to delete this challan.")

    sp = chl.get("stored_path") or ""
    if sp and not sp.startswith(("sample_", "test_upload_")):
        fp = UPLOADS_DIR / Path(sp).name
        if fp.exists():
            try:
                fp.unlink()
            except Exception:
                pass

    db.delete("challans", {"id": challan_id})
    if trip:
        remaining = db.select("challans", {"trip_id": trip["id"]})
        if not remaining and (trip.get("notes") or "").startswith("Uploaded by driver"):
            db.delete("activity_logs", {"trip_id": trip["id"]})
            db.delete("payments", {"trip_id": trip["id"]})
            db.delete("discrepancies", {"trip_id": trip["id"]})
            db.delete("trips", {"id": trip["id"]})
    return {"deleted": True, "challan_id": challan_id}


@app.post("/api/challans/scan-to-register")
async def scan_challan_to_register(
    file: UploadFile = File(...),
    truck_id: Optional[int] = Form(None),
    authorization: Optional[str] = Header(default=None),
):
    """
    Simple AI Scan -> Auto-Save to Virtual Register endpoint.
    Reads: date of delivery, originated place (from), destinated place (to),
    trip/challan number, and gross weight — and creates a database record automatically.
    """
    owner = require_user(authorization)
    require_role(owner, "truck_owner")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    file_hash = sha256_bytes(data)
    safe_name = f"scan_{owner['id']}_{file_hash[:8]}_{_safe_filename(file.filename)}"
    fp = UPLOADS_DIR / safe_name
    fp.write_bytes(data)

    owner_trucks = db.select("trucks", {"owner_id": owner["id"]})
    selected_truck = None
    if truck_id:
        selected_truck = next((t for t in owner_trucks if t["id"] == truck_id), None)
    if not selected_truck and owner_trucks:
        selected_truck = owner_trucks[0]

    # Pick depositor / mining company user for FK integrity
    depositors = db.select("users", {"role": "mining_company"})
    depositor = depositors[0] if depositors else owner
    plants = db.select("users", {"role": "plant"})
    plant_ref = plants[0] if plants else depositor

    fallback_trip = {
        "trip_code": f"TRP-{1001 + db.count('trips')}",
        "truck_number": selected_truck["registration_number"] if selected_truck else "PENDING",
        "expected_challan_no": "",
        "dispatched_qty_mt": 0.0,
        "dispatch_date": utcnow_iso()[:10],
        "origin_mine": "Mine Pit (Verify)",
        "destination_plant": "Destination Plant (Verify)",
        "material": "Mineral Ore",
    }

    extracted = extract_challan_fields(
        file_path=fp,
        file_bytes=data,
        file_name=file.filename or safe_name,
        trip=fallback_trip,
        stage="RECEIVED_STAMPED",
    )

    # Match truck from extracted plate if possible
    if not truck_id and extracted.get("truck_number") and owner_trucks:
        ext_norm = re.sub(r"[^A-Z0-9]", "", str(extracted["truck_number"]).upper())
        for t in owner_trucks:
            if re.sub(r"[^A-Z0-9]", "", t["registration_number"].upper()) == ext_norm:
                selected_truck = t
                break

    if not selected_truck:
        raise HTTPException(
            status_code=400,
            detail="Please register at least one truck before scanning a challan.",
        )

    # Check duplicate by SHA-256 hash or challan number
    existing_challans = db.select("challans")
    ext_trip_no = (
        extracted.get("trip_number")
        or extracted.get("challan_number")
        or extracted.get("pass_no")
        or f"TRP-{1001 + db.count('trips')}"
    ).strip()
    dup = next(
        (
            c
            for c in existing_challans
            if c.get("file_sha256") == file_hash
            or (
                ext_trip_no
                and (c.get("extracted_challan_no") or "").strip().upper() == ext_trip_no.upper()
            )
        ),
        None,
    )

    delivery_date = extracted.get("date") or utcnow_iso()[:10]
    origin_place = extracted.get("origin") or "Mine Origin (Review)"
    dest_place = extracted.get("destination") or "Destination Plant (Review)"
    gross_wt = extracted.get("gross_wt_mt")
    net_wt = extracted.get("net_wt_mt") or extracted.get("quantity_mt")
    recorded_wt = float(gross_wt if gross_wt is not None else (net_wt if net_wt is not None else 0.0))

    # Create unique trip_code for DB
    base_code = f"TRP-{1001 + db.count('trips')}"
    trip_code = base_code
    if db.get_one("trips", {"trip_code": trip_code}):
        trip_code = f"{base_code}-{random.randint(10, 99)}"

    trip = db.insert(
        "trips",
        {
            "trip_code": trip_code,
            "mining_company_id": depositor["id"],
            "plant_id": plant_ref["id"],
            "truck_id": selected_truck["id"],
            "driver_name": selected_truck["driver_name"],
            "material": extracted.get("material") or "Mineral Ore",
            "origin_mine": origin_place,
            "destination_plant": dest_place,
            "expected_challan_no": ext_trip_no,
            "dispatched_qty_mt": recorded_wt,
            "received_qty_mt": float(net_wt) if net_wt is not None else recorded_wt,
            "rate_per_mt": 480.0,
            "status": "DISCREPANCY" if dup else "UNLOADED",
            "dispatch_date": delivery_date,
            "notes": f"Auto-logged by AI scan from {file.filename}",
        },
    )

    anomalies = []
    if dup:
        anomalies.append({
            "code": "DUPLICATE_CHALLAN",
            "severity": "CRITICAL",
            "message": f"Possible duplicate of Challan #{dup['id']} (same document or challan number).",
        })

    chl = db.insert(
        "challans",
        {
            "trip_id": trip["id"],
            "stage": "RECEIVED_STAMPED",
            "uploaded_by_id": owner["id"],
            "file_name": file.filename or safe_name,
            "stored_path": safe_name,
            "file_sha256": file_hash,
            "raw_text": extracted.get("raw_text") or "",
            "extracted_challan_no": ext_trip_no,
            "extracted_truck_no": extracted.get("truck_number") or selected_truck["registration_number"],
            "extracted_qty_mt": recorded_wt,
            "extracted_date": delivery_date,
            "extracted_destination": dest_place,
            "extracted_material": extracted.get("material") or "Mineral Ore",
            "extracted_qr_token": extracted.get("qr_token"),
            "has_received_stamp": bool(extracted.get("has_received_stamp")),
            "doc_type": extracted.get("doc_type") or "TRANSPORT_CHALLAN",
            "pass_no": extracted.get("pass_no"),
            "permit_no": extracted.get("permit_no"),
            "eway_bill": extracted.get("eway_bill"),
            "transporter_name": extracted.get("transporter_name"),
            "grade": extracted.get("grade"),
            "gross_wt_mt": gross_wt if gross_wt is not None else recorded_wt,
            "tare_wt_mt": extracted.get("tare_wt_mt"),
            "net_wt_mt": net_wt,
            "gate_entry_no": extracted.get("gate_entry_no"),
            "po_no": extracted.get("po_no"),
            "hsn_code": extracted.get("hsn_code"),
            "wb_no": extracted.get("wb_no"),
            "qr_status": "NOT_PRESENT",
            "duplicate_detected": bool(dup),
            "duplicate_of_id": dup["id"] if dup else None,
            "assignment_match_score": 0 if dup else 100,
            "ocr_confidence": float(extracted.get("confidence") or 0.9),
            "risk_score": 50 if dup else 0,
            "ai_verdict": "FLAGGED" if dup else "AUTO_CLEAR",
            "anomalies_json": json.dumps(anomalies),
            "comparison_json": json.dumps({}),
            "extraction_engine": extracted.get("engine") or "Gemini Vision API",
            "review_status": "PENDING",
        },
    )

    _log(
        owner["name"],
        owner["role"],
        "CHALLAN_AUTO_LOGGED",
        f"AI scanned {file.filename} -> {ext_trip_no} | {delivery_date} | {origin_place} -> {dest_place} | Gross {recorded_wt:.3f} MT.",
        trip["id"],
    )

    return {
        "trip_id": trip["id"],
        "trip_code": trip["trip_code"],
        "challan_id": chl["id"],
        "duplicate_detected": bool(dup),
        "engine": extracted.get("engine"),
        "extracted_record": {
            "date_of_delivery": delivery_date,
            "origin": origin_place,
            "destination": dest_place,
            "trip_number": ext_trip_no,
            "gross_weight_mt": round(recorded_wt, 3),
            "truck_number": extracted.get("truck_number") or selected_truck["registration_number"],
        },
    }


@app.post("/api/challans/upload")
async def upload_challan(
    trip_id: int = Form(...),
    stage: str = Form("RECEIVED_STAMPED"),
    doc_type: Optional[str] = Form(None),
    file: UploadFile = File(...),
    override_challan_no: Optional[str] = Form(None),
    override_pass_no: Optional[str] = Form(None),
    override_truck_no: Optional[str] = Form(None),
    override_qty_mt: Optional[str] = Form(None),
    override_gross_wt_mt: Optional[str] = Form(None),
    override_tare_wt_mt: Optional[str] = Form(None),
    override_date: Optional[str] = Form(None),
    override_destination: Optional[str] = Form(None),
    override_gate_entry_no: Optional[str] = Form(None),
    override_po_no: Optional[str] = Form(None),
    override_wb_no: Optional[str] = Form(None),
    override_qr_token: Optional[str] = Form(None),
    authorization: Optional[str] = Header(default=None),
):
    uploader = require_user(authorization)
    require_role(uploader, "truck_owner")
    trip = db.get_one("trips", {"id": trip_id})
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found.")
    truck = db.get_one("trucks", {"id": trip["truck_id"]})
    if not truck or truck["owner_id"] != uploader["id"]:
        raise HTTPException(status_code=403, detail="You can only upload challans for your own trucks.")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    file_hash = sha256_bytes(data)
    safe_name = f"chl_{trip_id}_{file_hash[:8]}_{_safe_filename(file.filename)}"
    fp = UPLOADS_DIR / safe_name
    fp.write_bytes(data)

    overrides = {
        "doc_type": doc_type or None,
        "challan_number": override_challan_no or None,
        "pass_no": override_pass_no or None,
        "truck_number": override_truck_no or None,
        "quantity_mt": override_qty_mt if override_qty_mt not in (None, "") else None,
        "gross_wt_mt": override_gross_wt_mt if override_gross_wt_mt not in (None, "") else None,
        "tare_wt_mt": override_tare_wt_mt if override_tare_wt_mt not in (None, "") else None,
        "date": override_date or None,
        "destination": override_destination or None,
        "gate_entry_no": override_gate_entry_no or None,
        "po_no": override_po_no or None,
        "wb_no": override_wb_no or None,
        "qr_token": override_qr_token or None,
    }

    extracted = extract_challan_fields(
        file_path=fp,
        file_bytes=data,
        file_name=file.filename or safe_name,
        trip={**trip, "truck_number": truck["registration_number"]},
        stage=stage,
        manual_overrides=overrides,
    )
    ver = verify_challan(
        extracted=extracted,
        file_sha256=file_hash,
        trip=trip,
        truck=truck,
        stage=stage,
        existing_challans=db.select("challans"),
        qr_records=db.select("qr_registry"),
    )

    inserted = db.insert(
        "challans",
        {
            "trip_id": trip_id,
            "stage": stage,
            "uploaded_by_id": uploader["id"],
            "file_name": file.filename or safe_name,
            "stored_path": safe_name,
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
            "doc_type": extracted.get("doc_type") or ("WEIGHBRIDGE_SLIP" if stage == "PLANT_DELIVERY" else "TRANSPORT_CHALLAN"),
            "pass_no": extracted.get("pass_no"),
            "permit_no": extracted.get("permit_no"),
            "eway_bill": extracted.get("eway_bill"),
            "transporter_name": extracted.get("transporter_name"),
            "grade": extracted.get("grade"),
            "gross_wt_mt": extracted.get("gross_wt_mt"),
            "tare_wt_mt": extracted.get("tare_wt_mt"),
            "net_wt_mt": extracted.get("net_wt_mt") or extracted.get("quantity_mt"),
            "gate_entry_no": extracted.get("gate_entry_no"),
            "po_no": extracted.get("po_no"),
            "hsn_code": extracted.get("hsn_code"),
            "wb_no": extracted.get("wb_no"),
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
            "review_status": "PENDING",
        },
    )

    if trip["status"] == "ASSIGNED" and stage == "DEPARTURE":
        db.update("trips", trip_id, {"status": "IN_TRANSIT"})

    _log(
        uploader["name"],
        uploader["role"],
        "CHALLAN_AI_SCANNED",
        f"Uploaded {stage} challan on {trip['trip_code']} — AI Verdict: {ver['ai_verdict']} (Risk {ver['risk_score']}/100, QR: {ver['qr_status']}).",
        trip_id,
    )

    user_map = {u["id"]: sanitize_user(u) for u in db.select("users")}
    trip_map = {t["id"]: t for t in db.select("trips")}
    return _enrich_challan(inserted, user_map, trip_map)


@app.post("/api/challans/{challan_id}/review")
def review_challan(challan_id: int, payload: ReviewChallanPayload, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "mining_company")
    chl = db.get_one("challans", {"id": challan_id})
    if not chl:
        raise HTTPException(status_code=404, detail="Challan not found.")
    updated = db.update("challans", challan_id, {"review_status": payload.status})
    _log(actor["name"], "mining_company", "CHALLAN_REVIEWED", f"Marked challan #{challan_id} as {payload.status}.", chl["trip_id"])
    return updated


@app.post("/api/challans/{challan_id}/owner-confirm")
def owner_confirm_challan(challan_id: int, authorization: Optional[str] = Header(default=None)):
    owner = require_user(authorization)
    require_role(owner, "truck_owner")
    chl = db.get_one("challans", {"id": challan_id})
    if not chl:
        raise HTTPException(status_code=404, detail="Challan not found.")
    trip = db.get_one("trips", {"id": chl["trip_id"]})
    truck = db.get_one("trucks", {"id": trip["truck_id"]}) if trip else None
    if not truck or truck["owner_id"] != owner["id"]:
        raise HTTPException(status_code=403, detail="You can only confirm challans for your own trucks.")
    updated = db.update("challans", challan_id, {"review_status": "OWNER_CONFIRMED"})
    _log(owner["name"], "truck_owner", "CHALLAN_OWNER_CONFIRMED", f"Owner reviewed and confirmed extracted OCR details on challan #{challan_id}.", chl["trip_id"])
    return updated


@app.post("/api/payments/{payment_id}/approve")
def approve_payment(payment_id: int, payload: PaymentActionPayload, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "mining_company")
    pay = db.get_one("payments", {"id": payment_id})
    if not pay:
        raise HTTPException(status_code=404, detail="Payment not found.")
    deductions = float(payload.deductions or 0.0)
    net = round(max(0.0, float(pay["gross_amount"]) - deductions), 2)
    updated = db.update(
        "payments",
        payment_id,
        {
            "deductions": deductions,
            "net_amount": net,
            "status": "APPROVED",
            "payment_mode": payload.payment_mode,
            "bank_account_masked": payload.bank_account_masked,
            "notes": payload.notes or pay.get("notes") or "Approved for simulated disbursement.",
            "approved_at": utcnow_iso(),
        },
    )
    _log(actor["name"], "mining_company", "PAYMENT_APPROVED", f"Approved payment #{payment_id} for ₹{net:,.2f} (Deductions: ₹{deductions:,.2f}).", pay["trip_id"])
    return updated


@app.post("/api/payments/{payment_id}/simulate-pay")
def simulate_pay(payment_id: int, payload: PaymentActionPayload, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "mining_company")
    pay = db.get_one("payments", {"id": payment_id})
    if not pay:
        raise HTTPException(status_code=404, detail="Payment not found.")
    utr = _gen_utr()
    deductions = float(payload.deductions if payload.deductions is not None else pay.get("deductions", 0.0))
    net = round(max(0.0, float(pay["gross_amount"]) - deductions), 2)
    now = utcnow_iso()
    updated = db.update(
        "payments",
        payment_id,
        {
            "deductions": deductions,
            "net_amount": net,
            "status": "PAID",
            "payment_mode": payload.payment_mode,
            "reference_no": utr,
            "bank_account_masked": payload.bank_account_masked,
            "notes": payload.notes or f"Simulated {payload.payment_mode} settlement completed.",
            "approved_at": pay.get("approved_at") or now,
            "paid_at": now,
        },
    )
    db.update("trips", pay["trip_id"], {"status": "PAID"})
    _log(actor["name"], "mining_company", "PAYMENT_SETTLED", f"Simulated {payload.payment_mode} payout ₹{net:,.2f} completed (UTR: {utr}).", pay["trip_id"])
    return updated


@app.post("/api/batches/submit")
def submit_register_batch(payload: BatchSubmitPayload, authorization: Optional[str] = Header(default=None)):
    """Truck owner sends their recorded virtual register (trips & totals) to the Depositor."""
    owner = require_user(authorization)
    require_role(owner, "truck_owner")

    state = _enrich_state(owner)
    owner_trips = state["trips"]
    if payload.trip_ids:
        id_set = set(payload.trip_ids)
        selected = [t for t in owner_trips if t["id"] in id_set]
    else:
        selected = [t for t in owner_trips if (t.get("challan_count") or 0) > 0]

    if not selected:
        raise HTTPException(status_code=400, detail="No recorded trips with challans available to send.")

    depositors = db.select("users", {"role": "mining_company"})
    if not depositors:
        raise HTTPException(status_code=400, detail="No Depositor account found in the system.")
    depositor = depositors[0]

    total_gross = round(
        sum(
            float(
                (t.get("transport_challan") or {}).get("gross_wt_mt")
                or (t.get("weighbridge_slip") or {}).get("gross_wt_mt")
                or t.get("dispatched_qty_mt")
                or 0
            )
            for t in selected
        ),
        3,
    )
    total_amount = round(
        sum(float((t.get("payment") or {}).get("net_amount") or t.get("expected_amount") or 0) for t in selected),
        2,
    )

    try:
        seq = db.count("register_batches") + 1
    except Exception:
        seq = 1
    batch_code = f"REG-2026-{seq:03d}"
    batch = db.insert(
        "register_batches",
        {
            "batch_code": batch_code,
            "owner_id": owner["id"],
            "depositor_id": depositor["id"],
            "trip_ids_json": json.dumps([t["id"] for t in selected]),
            "trip_count": len(selected),
            "total_gross_mt": total_gross,
            "total_amount": total_amount,
            "status": "SUBMITTED",
            "notes": payload.notes or "Submitted virtual register for verification and payment.",
            "submitted_at": utcnow_iso(),
        },
    )
    _log(
        owner["name"],
        "truck_owner",
        "REGISTER_SENT_TO_DEPOSITOR",
        f"Sent register batch {batch_code} ({len(selected)} trips, {total_gross:.2f} MT, ₹{total_amount:,.2f}) to {depositor['organization']}.",
    )
    return batch


@app.post("/api/batches/{batch_id}/review")
def review_register_batch(batch_id: int, payload: BatchReviewPayload, authorization: Optional[str] = Header(default=None)):
    depositor = require_user(authorization)
    require_role(depositor, "mining_company")
    batch = db.get_one("register_batches", {"id": batch_id})
    if not batch:
        raise HTTPException(status_code=404, detail="Register batch not found.")
    new_status = payload.status if payload.status in ("REVIEWED", "PAID") else "REVIEWED"
    updated = db.update(
        "register_batches",
        batch_id,
        {"status": new_status, "reviewed_at": utcnow_iso()},
    )
    _log(
        depositor["name"],
        "mining_company",
        "REGISTER_BATCH_REVIEWED",
        f"Marked register batch {batch['batch_code']} as {new_status}.",
    )
    return updated


@app.post("/api/batches/{batch_id}/pay")
def pay_register_batch(
    batch_id: int,
    payload: BatchPayPayload,
    authorization: Optional[str] = Header(default=None),
):
    """
    AI-calculated batch billing & simulated payout from Depositor to Truck Owner.
    Recomputes every trip's payable weight & amount server-side, marks linked
    payments & trips as PAID with a single UTR reference, and settles the batch.
    """
    depositor = require_user(authorization)
    require_role(depositor, "mining_company")

    batch = db.get_one("register_batches", {"id": batch_id})
    if not batch:
        raise HTTPException(status_code=404, detail="Register batch not found.")
    if batch.get("depositor_id") != depositor["id"]:
        raise HTTPException(status_code=403, detail="Not authorized to pay this register batch.")

    trip_ids = json.loads(batch.get("trip_ids_json") or "[]")
    if not trip_ids:
        raise HTTPException(status_code=400, detail="This register batch has no trips to pay.")

    utr = _gen_utr()
    now = utcnow_iso()
    total_deductions = max(0.0, float(payload.deductions or 0.0))

    line_items = []
    total_payable_mt = 0.0
    total_gross = 0.0

    for tid in trip_ids:
        trip = db.get_one("trips", {"id": tid})
        if not trip:
            continue
        t_challans = db.select("challans", {"trip_id": tid})
        tc = next((c for c in t_challans if c.get("doc_type") == "TRANSPORT_CHALLAN"), None)
        wb = next((c for c in t_challans if c.get("doc_type") == "WEIGHBRIDGE_SLIP"), None)
        payable_mt = float(
            (wb or {}).get("net_wt_mt")
            or (tc or {}).get("net_wt_mt")
            or trip.get("received_qty_mt")
            or (tc or {}).get("gross_wt_mt")
            or trip.get("dispatched_qty_mt")
            or 0.0
        )
        rate = float(payload.rate_per_mt) if (payload.rate_per_mt is not None and payload.rate_per_mt > 0) else float(trip.get("rate_per_mt") or 480.0)
        gross = round(payable_mt * rate, 2)
        total_payable_mt += payable_mt
        total_gross += gross
        line_items.append((trip, payable_mt, rate, gross))

    if not line_items:
        raise HTTPException(status_code=400, detail="No valid trips found in this batch.")

    total_gross = round(total_gross, 2)
    total_deductions = round(min(total_deductions, total_gross), 2)
    total_net = round(max(0.0, total_gross - total_deductions), 2)

    # Distribute deductions proportionally so sum of payment rows matches exact batch net
    remaining_ded = total_deductions
    for idx, (trip, payable_mt, rate, gross) in enumerate(line_items):
        if idx == len(line_items) - 1:
            line_ded = round(remaining_ded, 2)
        elif total_gross > 0:
            line_ded = round((gross / total_gross) * total_deductions, 2)
            remaining_ded -= line_ded
        else:
            line_ded = 0.0
        line_net = round(max(0.0, gross - line_ded), 2)

        existing_pay = db.get_one("payments", {"trip_id": trip["id"]})
        pay_fields = {
            "payable_qty_mt": round(payable_mt, 3),
            "rate_per_mt": rate,
            "gross_amount": gross,
            "deductions": line_ded,
            "net_amount": line_net,
            "status": "PAID",
            "payment_mode": payload.payment_mode,
            "reference_no": utr,
            "bank_account_masked": payload.bank_account_masked,
            "notes": payload.notes or f"Paid in batch {batch['batch_code']} ({payload.payment_mode}).",
            "approved_at": (existing_pay or {}).get("approved_at") or now,
            "paid_at": now,
        }
        if existing_pay:
            db.update("payments", existing_pay["id"], pay_fields)
        else:
            db.insert("payments", {"trip_id": trip["id"], "owner_id": batch["owner_id"], **pay_fields})

        db.update("trips", trip["id"], {"status": "PAID", "rate_per_mt": rate, "verified_at": trip.get("verified_at") or now})

    note_summary = (
        f"Paid via {payload.payment_mode} | UTR: {utr} | "
        f"Gross: ₹{total_gross:,.2f} | Deductions: ₹{total_deductions:,.2f} | Net: ₹{total_net:,.2f}"
    )
    if payload.notes:
        note_summary = f"{payload.notes} — {note_summary}"

    updated_batch = db.update(
        "register_batches",
        batch_id,
        {
            "status": "PAID",
            "total_amount": total_net,
            "notes": note_summary,
            "reviewed_at": now,
        },
    )

    _log(
        depositor["name"],
        "mining_company",
        "BATCH_PAYMENT_SETTLED",
        f"Paid register batch {batch['batch_code']} ({len(line_items)} trips, {total_payable_mt:.2f} MT) — ₹{total_net:,.2f} via {payload.payment_mode} (UTR: {utr}).",
    )

    return {
        "batch": updated_batch,
        "receipt": {
            "batch_code": batch["batch_code"],
            "reference_no": utr,
            "payment_mode": payload.payment_mode,
            "bank_account_masked": payload.bank_account_masked,
            "trip_count": len(line_items),
            "total_payable_mt": round(total_payable_mt, 3),
            "gross_amount": total_gross,
            "deductions": total_deductions,
            "net_amount": total_net,
            "paid_at": now,
        },
    }


@app.get("/api/files/{filename}")
def get_file(filename: str):
    fp = UPLOADS_DIR / Path(filename).name
    if not fp.exists():
        raise HTTPException(status_code=404, detail="File not found.")
    return FileResponse(fp)


@app.post("/api/qr-registry")
def add_qr_registry(payload: QrRegistryCreate, authorization: Optional[str] = Header(default=None)):
    actor = require_user(authorization)
    require_role(actor, "mining_company")
    token = payload.qr_token.strip().upper()
    if db.get_one("qr_registry", {"qr_token": token}):
        raise HTTPException(status_code=400, detail=f"QR token '{token}' already exists in registry.")
    rec = db.insert(
        "qr_registry",
        {
            "qr_token": token,
            "challan_number": payload.challan_number.strip().upper(),
            "truck_number": payload.truck_number.strip().upper(),
            "material": payload.material.strip(),
            "authorized_qty_mt": float(payload.authorized_qty_mt),
            "origin_mine": payload.origin_mine.strip(),
            "destination_plant": payload.destination_plant.strip(),
            "issued_date": payload.issued_date or utcnow_iso()[:10],
            "authority": payload.authority.strip(),
            "is_active": True,
        },
    )
    _log(actor["name"], "mining_company", "QR_REGISTERED", f"Added authorized QR token '{token}' for truck {rec['truck_number']}.")
    return rec


@app.get("/api/register/export")
def export_register(
    format: str = Query("csv"),
    token: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
):
    user = require_user(authorization, token)
    require_role(user, "mining_company", "truck_owner")
    state = _enrich_state(user)
    headers = [
        "Trip Code",
        "Date",
        "Truck No",
        "Truck Owner",
        "Driver",
        "Material",
        "Origin Mine",
        "Destination Plant",
        "Expected Challan",
        "Pass No / Ch.No",
        "Trans. Net (MT)",
        "WB Gate Entry",
        "WB No",
        "WB Net (MT)",
        "Dual Diff (MT)",
        "Reconciliation",
        "Decision",
        "PO No",
        "Dispatched (MT)",
        "Received (MT)",
        "Variance (MT)",
        "Rate (INR/MT)",
        "Amount (INR)",
        "Trip Status",
        "AI Max Risk",
        "Payment Status",
        "UTR Reference",
    ]
    rows = []
    for t in state["trips"]:
        pay = t.get("payment") or {}
        tc = t.get("transport_challan") or {}
        wb = t.get("weighbridge_slip") or {}
        rec = t.get("reconciliation") or {}
        dec = t.get("decision") or {}
        rows.append(
            [
                t["trip_code"],
                t["dispatch_date"],
                t["truck_number"],
                t["owner_org"] or t["owner_name"],
                t["driver_name"],
                t["material"],
                t["origin_mine"],
                t["destination_plant"],
                t["expected_challan_no"],
                tc.get("pass_no") or wb.get("pass_no") or "",
                tc.get("net_wt_mt") or tc.get("extracted_qty_mt") or "",
                wb.get("gate_entry_no") or "",
                wb.get("wb_no") or "",
                wb.get("net_wt_mt") or wb.get("extracted_qty_mt") or "",
                rec.get("weight_diff_mt") if rec.get("weight_diff_mt") is not None else "",
                rec.get("status") or "INCOMPLETE",
                dec.get("decision") or "HOLD_AWAITING_DOCS",
                wb.get("po_no") or "",
                t["dispatched_qty_mt"],
                t["received_qty_mt"] if t["received_qty_mt"] is not None else "",
                t["quantity_variance_mt"] if t["quantity_variance_mt"] is not None else "",
                t["rate_per_mt"],
                pay.get("net_amount", t["expected_amount"]),
                t["status"],
                t["max_risk_score"],
                pay.get("status", "NOT_INITIATED"),
                pay.get("reference_no", ""),
            ]
        )

    if format.lower() == "xlsx":
        import openpyxl

        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Digital Challan Register"
        ws.append(headers)
        for r in rows:
            ws.append(r)
        stream = io.BytesIO()
        wb.save(stream)
        stream.seek(0)
        return StreamingResponse(
            stream,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="MineLedger_Digital_Register.xlsx"'},
        )

    sio = io.StringIO()
    writer = csv.writer(sio)
    writer.writerow(headers)
    writer.writerows(rows)
    return StreamingResponse(
        iter([sio.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="MineLedger_Digital_Register.csv"'},
    )
