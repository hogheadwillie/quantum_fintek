"""Admin-only post-quantum key lifecycle. Never serialize private material."""
from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.core.config import get_settings
from app.core.pq_keys import generate_key, vault_cipher, verify_key
from app.db.models import AuditEvent, PostQuantumKey
from app.db.session import get_db
from app.identity.security import TokenPayload

router = APIRouter(prefix="/security/pq", tags=["post-quantum"])
Admin = Depends(require_roles("admin"))


class KeyCreate(BaseModel):
    label: str = Field(min_length=1, max_length=80, pattern=r"\S")
    algorithm: Literal["ML-KEM-768", "ML-KEM-1024"] = "ML-KEM-768"


class KeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    label: str
    algorithm: str
    public_key: str
    fingerprint: str
    created_at: datetime
    revoked_at: datetime | None


def cipher_or_503():
    try:
        return vault_cipher(get_settings().pq_wrapping_key.get_secret_value())
    except (ValueError, TypeError):
        raise HTTPException(503, "Post-quantum vault wrapping key is not configured") from None


def audit(db, user, action, key_id):
    db.add(AuditEvent(actor_id=uuid.UUID(user.sub), action=action, resource=f"pq:{key_id}", detail=""))


@router.get("/status")
def vault_status(_user: TokenPayload = Admin):
    try:
        cipher_or_503()
        from pqcrypto.kem import ml_kem_768, ml_kem_1024  # noqa: F401
        ready = True
    except (HTTPException, ImportError, OSError):
        ready = False
    return {"configured": ready, "algorithms": ["ML-KEM-768", "ML-KEM-1024"], "storage": "wrapped-database"}


@router.get("/keys", response_model=list[KeyOut])
async def list_keys(_user: TokenPayload = Admin, db: AsyncSession = Depends(get_db),
                    offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100)):
    return (await db.scalars(select(PostQuantumKey).order_by(
        PostQuantumKey.created_at.desc(), PostQuantumKey.id.desc()).offset(offset).limit(limit))).all()


@router.post("/keys", response_model=KeyOut, status_code=201)
async def create_key(body: KeyCreate, user: TokenPayload = Admin, db: AsyncSession = Depends(get_db)):
    cipher = cipher_or_503()
    try:
        public, wrapped, fingerprint = await asyncio.to_thread(generate_key, body.algorithm, cipher)
    except Exception:
        raise HTTPException(503, "ML-KEM generation or self-test failed") from None
    key = PostQuantumKey(id=uuid.uuid4(), label=body.label.strip(), algorithm=body.algorithm,
                         public_key=public, wrapped_private_key=wrapped, fingerprint=fingerprint,
                         created_by=uuid.UUID(user.sub))
    db.add(key)
    audit(db, user, "security.pq.generate", key.id)
    await db.commit()
    await db.refresh(key)
    return key


async def active_key(db, key_id):
    key = await db.scalar(select(PostQuantumKey).where(PostQuantumKey.id == key_id).with_for_update())
    if key is None:
        raise HTTPException(404, "Key not found")
    if key.revoked_at is not None or key.wrapped_private_key is None:
        raise HTTPException(409, "Key has been revoked")
    return key


@router.post("/keys/{key_id}/verify")
async def self_test(key_id: uuid.UUID, user: TokenPayload = Admin, db: AsyncSession = Depends(get_db)):
    key = await active_key(db, key_id)
    cipher = cipher_or_503()
    try:
        valid = await asyncio.to_thread(verify_key, key.algorithm, cipher, key.public_key, key.wrapped_private_key)
    except Exception:
        valid = False
    audit(db, user, "security.pq.verify" if valid else "security.pq.verify.failed", key.id)
    await db.commit()
    if not valid:
        raise HTTPException(409, "Key verification failed")
    return {"verified": True}


@router.post("/keys/{key_id}/revoke", response_model=KeyOut)
async def revoke_key(key_id: uuid.UUID, user: TokenPayload = Admin, db: AsyncSession = Depends(get_db)):
    key = await active_key(db, key_id)
    key.revoked_at = datetime.now(timezone.utc)
    key.wrapped_private_key = None
    audit(db, user, "security.pq.revoke", key.id)
    await db.commit()
    await db.refresh(key)
    return key
