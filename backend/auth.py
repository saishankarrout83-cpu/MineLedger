import hashlib
import hmac
import secrets
from typing import Optional

from fastapi import HTTPException

from database import db, utcnow_iso

DEMO_PASSWORDS = {
    "dispatch@kalingamines.in": "mine123",
    "vikram@mohantyfleet.in": "owner123",
    "santosh@swaincarriers.in": "owner123",
    "ramesh@mohantyfleet.in": "driver123",
    "dinesh@swaincarriers.in": "driver123",
    "gate@paradeepsteel.in": "plant123",
    "receiving@kalinganagarpower.in": "plant123",
}


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    salt, expected_hex = stored_hash.split("$", 1)
    actual_hex = hash_password(password, salt=salt).split("$", 1)[1]
    return hmac.compare_digest(actual_hex, expected_hex)


def sanitize_user(user: dict) -> dict:
    return {k: v for k, v in user.items() if k != "password_hash"}


def create_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    db.insert(
        "sessions",
        {
            "token": token,
            "user_id": user_id,
            "created_at": utcnow_iso(),
        },
    )
    return token


def get_user_by_token(token: Optional[str]) -> Optional[dict]:
    if not token:
        return None
    session = db.get_one("sessions", {"token": token})
    if not session:
        return None
    user = db.get_one("users", {"id": session["user_id"]})
    return user


def revoke_token(token: Optional[str]):
    if token:
        db.delete("sessions", {"token": token})


def extract_bearer_token(authorization: Optional[str], query_token: Optional[str] = None) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    if query_token:
        return query_token.strip()
    return None


def require_user(authorization: Optional[str], query_token: Optional[str] = None) -> dict:
    token = extract_bearer_token(authorization, query_token)
    user = get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    return user


def require_role(user: dict, *allowed_roles: str):
    if user.get("role") not in allowed_roles:
        raise HTTPException(
            status_code=403,
            detail=f"Access denied. This action requires role: {', '.join(allowed_roles)}.",
        )
