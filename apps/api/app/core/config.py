"""Application settings."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"
    secret_key: str = "change-me-in-production-use-openssl-rand-hex-32"
    database_url: str = "postgresql+asyncpg://quantum:quantum@localhost:5432/quantum_fintek"

    redis_url: str = "redis://localhost:6379/0"
    redis_password: str = Field(default="", description="Optional; merged into client if URL has no password")
    redis_mode: str = Field(default="standalone", description="standalone | cluster")
    redis_cluster_nodes: str = Field(default="", description="Comma-separated host:port list when redis_mode=cluster")
    redis_key_prefix: str = "qf"
    redis_ssl: bool = Field(default=False, description="Enable TLS to Redis (production)")
    redis_ssl_cert_reqs: str = Field(default="required", description="none | optional | required")

    redis_socket_connect_timeout: float = Field(default=2.0)
    redis_socket_timeout: float = Field(default=5.0)
    redis_cluster_error_retry_attempts: int = Field(default=5)

    # When Redis is unreachable during denylist check: True = reject token (safe)
    auth_fail_closed: bool = Field(
        default=True,
        description="If True, Redis errors during denylist/session checks deny the request",
    )

    cors_origins: str = (
        "http://localhost:3000,http://app.localhost,http://api.localhost,http://localhost"
    )
    cors_allow_methods: str = Field(default="GET,POST,PUT,PATCH,DELETE,OPTIONS")
    cors_allow_headers: str = Field(default="Authorization,Content-Type,Accept,X-Request-Id")

    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 14

    jwt_algorithm: str = Field(default="RS256")
    jwt_key_id: str = Field(default="qf-key-1")
    jwt_private_key_pem: str = Field(default="")
    jwt_public_key_pem: str = Field(default="")
    jwt_previous_public_keys_json: str = Field(default="")

    jwt_auto_rotate: bool = Field(default=False)
    jwt_rotation_interval_seconds: int = Field(default=86_400)
    jwt_key_store_path: str = Field(default="")
    jwt_max_previous_keys: int = Field(default=2)
    jwt_key_bits: int = Field(default=2048)
    jwt_kid_prefix: str = Field(default="qf-key")
    jwt_auto_bootstrap: bool = Field(default=True)

    jwt_jwks_cache_max_age: int = Field(default=300)
    jwt_jwks_stale_while_revalidate: int = Field(default=60)

    enable_openapi: bool | None = Field(default=None)
    enable_hsts: bool = Field(default=False)
    hsts_max_age: int = Field(default=31536000)

    platform_admin_ids: str = Field(default="", description="Comma-separated, operator-approved existing user UUIDs")
    pq_wrapping_key: SecretStr = Field(default=SecretStr(""))
    alpaca_api_key_id: SecretStr = Field(default=SecretStr(""))
    alpaca_api_secret_key: SecretStr = Field(default=SecretStr(""))
    alpaca_feed: Literal["iex", "sip", "delayed_sip"] = "iex"

    # WebSocket auth re-check interval (seconds)
    ws_auth_recheck_seconds: int = Field(default=30)

    rate_limit_trading: int = 60
    rate_limit_global: int = 600
    rate_limit_window: int = 60

    @property
    def platform_admin_uuid_set(self) -> set[str]:
        from uuid import UUID
        return {str(UUID(value.strip())) for value in self.platform_admin_ids.split(",") if value.strip()}

    @property
    def is_production(self) -> bool:
        return (self.app_env or "").lower() in {"production", "prod"}

    @property
    def openapi_enabled(self) -> bool:
        if self.enable_openapi is not None:
            return bool(self.enable_openapi)
        return not self.is_production

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def cors_methods_list(self) -> list[str]:
        return [m.strip() for m in self.cors_allow_methods.split(",") if m.strip()]

    @property
    def cors_headers_list(self) -> list[str]:
        return [h.strip() for h in self.cors_allow_headers.split(",") if h.strip()]

    @property
    def redis_cluster_node_list(self) -> list[tuple[str, int]]:
        nodes: list[tuple[str, int]] = []
        for part in self.redis_cluster_nodes.split(","):
            part = part.strip()
            if not part:
                continue
            if ":" in part:
                host, port_s = part.rsplit(":", 1)
                nodes.append((host.strip(), int(port_s)))
            else:
                nodes.append((part, 6379))
        return nodes

    @model_validator(mode="after")
    def _validate_jwt_for_env(self) -> "Settings":
        # Reject malformed operator configuration at startup.
        _ = self.platform_admin_uuid_set
        env = (self.app_env or "").lower()
        alg = (self.jwt_algorithm or "").upper()
        has_pem = bool((self.jwt_private_key_pem or "").strip())
        has_store = bool((self.jwt_key_store_path or "").strip())
        if env in {"production", "prod"}:
            if alg.startswith("HS"):
                raise ValueError("jwt_algorithm HS* is not allowed in production; use RS256")
            if alg.startswith("RS") and not has_pem and not has_store:
                raise ValueError(
                    "production RS256 requires jwt_private_key_pem or jwt_key_store_path"
                )
            if self.secret_key.startswith("change-me"):
                raise ValueError("secret_key must be changed in production")
            if not (self.redis_password or "").strip() and "@" not in (self.redis_url or ""):
                # Soft warning path: still allow but prefer password
                pass
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
