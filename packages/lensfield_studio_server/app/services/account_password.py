"""Encrypt trading credentials with a local key kept outside the database."""

import os
from functools import lru_cache

from cryptography.fernet import Fernet
from pydantic import SecretStr

from app.config import PROJECT_DIR, get_settings


@lru_cache
def account_cipher() -> Fernet:
    configured = get_settings().account_encryption_key
    if configured:
        return Fernet(configured.get_secret_value())
    path = PROJECT_DIR / ".account.key"
    try:
        fd = os.open(path, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600)
    except FileExistsError:
        return Fernet(path.read_bytes())
    key = Fernet.generate_key()
    with os.fdopen(fd, "wb") as file:
        file.write(key)
    return Fernet(key)


def encrypt_password(password: SecretStr) -> bytes:
    return account_cipher().encrypt(password.get_secret_value().encode("utf-8"))
