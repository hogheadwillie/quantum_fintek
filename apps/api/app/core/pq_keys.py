"""ML-KEM operations and authenticated encryption of stored key material."""
from __future__ import annotations

import base64
import hashlib
import hmac
from importlib import import_module

from cryptography.fernet import Fernet

ALGORITHMS = {"ML-KEM-768": "ml_kem_768", "ML-KEM-1024": "ml_kem_1024"}


def vault_cipher(wrapping_key: str) -> Fernet:
    # Never derive the wrapping key from JWT or a default application secret.
    return Fernet(wrapping_key.encode("ascii"))


def generate_key(algorithm: str, cipher: Fernet) -> tuple[str, str, str]:
    kem = import_module("pqcrypto.kem." + ALGORITHMS[algorithm])
    public, private = kem.generate_keypair()
    ciphertext, shared = kem.encrypt(public)
    if not hmac.compare_digest(shared, kem.decrypt(private, ciphertext)):
        raise RuntimeError("ML-KEM self-test failed")
    return (
        base64.b64encode(public).decode("ascii"),
        cipher.encrypt(private).decode("ascii"),
        hashlib.sha256(public).hexdigest(),
    )


def verify_key(algorithm: str, cipher: Fernet, public_b64: str, wrapped: str) -> bool:
    kem = import_module("pqcrypto.kem." + ALGORITHMS[algorithm])
    public = base64.b64decode(public_b64, validate=True)
    private = cipher.decrypt(wrapped.encode("ascii"))
    ciphertext, shared = kem.encrypt(public)
    return hmac.compare_digest(shared, kem.decrypt(private, ciphertext))
