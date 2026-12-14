from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=PROJECT_DIR / ".env", env_file_encoding="utf-8", extra="ignore", hide_input_in_errors=True,
    )
    app_name: str = "Lensfield Studio Server"
    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)
    reload: bool = False
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    tqsdk_username: str | None = None
    tqsdk_password: str | None = Field(default=None, repr=False)
    mysql_host: str = "127.0.0.1"
    mysql_port: int = Field(default=3306, ge=1, le=65535)
    mysql_user: str = "root"
    mysql_password: SecretStr = SecretStr("")
    mysql_database: str = "lensfield_studio"
    account_encryption_key: SecretStr | None = None
    auth_enabled: bool = True
    auth_username: str = Field(default="", max_length=64)
    auth_password_hash: SecretStr = SecretStr("")
    auth_origin: str = ""
    session_expire_days: int = Field(default=30, ge=1, le=365)
    redis_host: str = "127.0.0.1"
    redis_port: int = Field(default=6379, ge=1, le=65535)
    redis_db: int = Field(default=0, ge=0)
    redis_password: SecretStr | None = None

    @model_validator(mode="after")
    def validate_auth(self):
        if self.auth_origin:
            origin = urlsplit(self.auth_origin)
            if (origin.scheme != "https" or not origin.hostname or origin.username is not None
                    or self.auth_origin != f"https://{origin.netloc}"):
                raise ValueError("AUTH_ORIGIN 应为 HTTPS 站点来源，不含路径和末尾斜杠")
            if not self.auth_enabled:
                raise ValueError("部署模式必须开启登录认证")
        elif self.host not in {"127.0.0.1", "::1", "localhost"}:
            raise ValueError("非本机监听需配置 HTTPS 站点 AUTH_ORIGIN")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
