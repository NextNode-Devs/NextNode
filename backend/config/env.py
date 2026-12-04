"""The only module that reads ``os.environ``.

Every setting is parsed and validated here when Django starts, so a bad
environment fails immediately with a message naming the variable. New
variables go in this module and in ``backend/.env.example``.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote, urlsplit

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENVIRONMENTS = ("development", "test", "production")


class ImproperlyConfiguredEnv(RuntimeError):
    pass


@dataclass(frozen=True)
class Database:
    name: str
    user: str
    password: str
    host: str
    port: int


@dataclass(frozen=True)
class Clerk:
    issuer: str
    jwks_url: str
    authorized_parties: tuple[str, ...]
    # NN-48: deletes the Clerk user when an account is deleted. Optional in
    # development; without it, deleting an account is refused.
    secret_key: str = ""


@dataclass(frozen=True)
class Stripe:
    secret_key: str
    webhook_secret: str
    # CI's end-to-end run (docs/proposals/ci.md): checkout skips Stripe, webhooks are still verified.
    fake_checkout: bool = False

    def __repr__(self) -> str:  # never print keys, even in a traceback
        return f"Stripe(secret_key=***, webhook_secret=***, fake_checkout={self.fake_checkout})"


@dataclass(frozen=True)
class GitHub:
    """The NextNode GitHub App (#199). Registered once by NextNode; each client
    installs it on their own account, so their repositories stay theirs."""

    app_id: str
    slug: str  # github.com/apps/<slug>
    private_key: str  # PEM text; read from GITHUB_APP_PRIVATE_KEY_PATH
    webhook_secret: str
    template_repo: str  # owner/name of the public template repository
    api_url: str = "https://api.github.com"
    fake: bool = False  # tests and CI: no network

    def __repr__(self) -> str:  # never print the key or secret, even in a traceback
        return f"GitHub(app_id={self.app_id!r}, slug={self.slug!r}, private_key=***, webhook_secret=***)"


@dataclass(frozen=True)
class Uploads:
    """Private requirement documents (#3). Limits confirmed: 10 MB, 10 files."""

    private_media_root: Path
    max_bytes: int
    max_files_per_project: int


@dataclass(frozen=True)
class Env:
    environment: str
    debug: bool
    secret_key: str
    allowed_hosts: tuple[str, ...]
    frontend_origins: tuple[str, ...]
    database: Database
    clerk: Clerk | None
    stripe: Stripe | None
    deposit_percent: int
    redis_url: str
    uploads: Uploads
    github: GitHub | None = None
    # Repository admins must have used Clerk's two-step sign-in (#199). Clerk MFA is
    # a paid feature, so it is off until NextNode upgrades; GitHub's own 2FA applies.
    repo_admin_require_mfa: bool = False

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


def _required(source: dict[str, str], name: str) -> str:
    value = source.get(name, "").strip()
    if not value:
        raise ImproperlyConfiguredEnv(f"{name} is required. See backend/.env.example.")
    return value


def _bool(source: dict[str, str], name: str, default: bool) -> bool:
    raw = source.get(name, "").strip().lower()
    if not raw:
        return default
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    raise ImproperlyConfiguredEnv(f"{name} must be true or false, got {raw!r}.")


def _list(source: dict[str, str], name: str, default: str = "") -> tuple[str, ...]:
    return tuple(item.strip() for item in source.get(name, default).split(",") if item.strip())


def _origin(value: str, name: str) -> str:
    parts = urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.netloc or parts.path not in ("", "/"):
        raise ImproperlyConfiguredEnv(
            f"{name} must be an origin like https://app.example.com, got {value!r}."
        )
    return f"{parts.scheme}://{parts.netloc}"


def _database(url: str) -> Database:
    parts = urlsplit(url)
    if parts.scheme not in ("postgres", "postgresql") or not parts.hostname or not parts.path.strip("/"):
        raise ImproperlyConfiguredEnv(
            "DATABASE_URL must look like postgres://user:password@host:5432/dbname (PostgreSQL only)."
        )
    return Database(
        name=parts.path.lstrip("/"),
        user=unquote(parts.username or ""),
        password=unquote(parts.password or ""),
        host=parts.hostname,
        port=parts.port or 5432,
    )


def _clerk(source: dict[str, str], frontend_origins: tuple[str, ...], production: bool) -> Clerk | None:
    issuer = source.get("CLERK_ISSUER", "").strip().rstrip("/")
    if not issuer:
        if production:
            raise ImproperlyConfiguredEnv("CLERK_ISSUER is required in production.")
        return None
    if not issuer.startswith("https://"):
        raise ImproperlyConfiguredEnv(
            "CLERK_ISSUER must be the https:// Frontend API URL of the Clerk instance."
        )
    return Clerk(
        issuer=issuer,
        jwks_url=source.get("CLERK_JWKS_URL", "").strip() or f"{issuer}/.well-known/jwks.json",
        authorized_parties=_list(source, "CLERK_AUTHORIZED_PARTIES") or frontend_origins,
        secret_key=source.get("CLERK_SECRET_KEY", "").strip(),
    )


def _stripe(source: dict[str, str], production: bool) -> Stripe | None:
    secret_key = source.get("STRIPE_SECRET_KEY", "").strip()
    webhook_secret = source.get("STRIPE_WEBHOOK_SECRET", "").strip()
    if _bool(source, "STRIPE_FAKE_CHECKOUT", False):
        if production:
            raise ImproperlyConfiguredEnv(
                "STRIPE_FAKE_CHECKOUT is for tests; it can't be used in production."
            )
        if secret_key:
            raise ImproperlyConfiguredEnv(
                "STRIPE_FAKE_CHECKOUT replaces Stripe; leave STRIPE_SECRET_KEY empty."
            )
        if not webhook_secret.startswith("whsec_"):
            raise ImproperlyConfiguredEnv("STRIPE_FAKE_CHECKOUT needs a STRIPE_WEBHOOK_SECRET (whsec_...).")
        return Stripe(secret_key="", webhook_secret=webhook_secret, fake_checkout=True)
    if not secret_key and not webhook_secret:
        return None  # payments off; the webhook answers 503
    if not secret_key or not webhook_secret:
        raise ImproperlyConfiguredEnv("Set both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET, or neither.")
    live = secret_key.startswith(("sk_live_", "rk_live_"))
    if live and not production:
        raise ImproperlyConfiguredEnv("STRIPE_SECRET_KEY is a live key; use a test key (sk_test_...).")
    if not live and not secret_key.startswith(("sk_test_", "rk_test_")):
        raise ImproperlyConfiguredEnv("STRIPE_SECRET_KEY must be a Stripe secret key (sk_test_...).")
    if not webhook_secret.startswith("whsec_"):
        raise ImproperlyConfiguredEnv("STRIPE_WEBHOOK_SECRET must be a webhook signing secret (whsec_...).")
    return Stripe(secret_key=secret_key, webhook_secret=webhook_secret)


DEFAULT_TEMPLATE_REPO = "NextNode-Devs/nextnode-project-template"


def _github(source: dict[str, str], production: bool) -> GitHub | None:
    template = source.get("GITHUB_TEMPLATE_REPO", "").strip() or DEFAULT_TEMPLATE_REPO
    secret = source.get("GITHUB_WEBHOOK_SECRET", "").strip()
    if _bool(source, "GITHUB_FAKE", False):
        if production:
            raise ImproperlyConfiguredEnv("GITHUB_FAKE is for tests; it can't be used in production.")
        return GitHub("0", "nextnode-test", "", secret or "github-test-secret", template, fake=True)
    app_id = source.get("GITHUB_APP_ID", "").strip()
    slug = source.get("GITHUB_APP_SLUG", "").strip()
    key_path = source.get("GITHUB_APP_PRIVATE_KEY_PATH", "").strip()
    if not any((app_id, slug, key_path, secret)):
        return None  # the GitHub App is off; the repository page says so
    missing = [
        name
        for name, value in (
            ("GITHUB_APP_ID", app_id),
            ("GITHUB_APP_SLUG", slug),
            ("GITHUB_APP_PRIVATE_KEY_PATH", key_path),
            ("GITHUB_WEBHOOK_SECRET", secret),
        )
        if not value
    ]
    if missing:
        raise ImproperlyConfiguredEnv(
            f"Set all of the GitHub App settings, or none. Missing: {', '.join(missing)}."
        )
    if not app_id.isdigit():
        raise ImproperlyConfiguredEnv("GITHUB_APP_ID must be the App ID number from the app's settings page.")
    path = Path(key_path) if Path(key_path).is_absolute() else BASE_DIR / key_path
    try:
        private_key = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ImproperlyConfiguredEnv(f"GITHUB_APP_PRIVATE_KEY_PATH: can't read {path}.") from exc
    if "PRIVATE KEY" not in private_key:
        raise ImproperlyConfiguredEnv("GITHUB_APP_PRIVATE_KEY_PATH must point to the app's .pem private key.")
    if len(secret) < 20:
        raise ImproperlyConfiguredEnv("GITHUB_WEBHOOK_SECRET must be a long random string (20+ characters).")
    return GitHub(app_id, slug, private_key, secret, template)


def _redis_url(source: dict[str, str], production: bool) -> str:
    """The Channels layer (#1). Local Redis from docker-compose.yml by default."""
    url = source.get("REDIS_URL", "").strip()
    if not url:
        if production:
            raise ImproperlyConfiguredEnv("REDIS_URL is required in production.")
        return "redis://localhost:6379/0"
    parts = urlsplit(url)
    if parts.scheme not in ("redis", "rediss") or not parts.hostname:
        raise ImproperlyConfiguredEnv("REDIS_URL must look like redis://host:6379/0.")
    return url


def _percent(source: dict[str, str], name: str, default: int) -> int:
    raw = source.get(name, "").strip()
    if not raw:
        return default
    if not raw.isdigit() or not 1 <= int(raw) <= 100:
        raise ImproperlyConfiguredEnv(f"{name} must be a whole number from 1 to 100, got {raw!r}.")
    return int(raw)


def _positive(source: dict[str, str], name: str, default: int) -> int:
    raw = source.get(name, "").strip()
    if not raw:
        return default
    if not raw.isdigit() or int(raw) < 1:
        raise ImproperlyConfiguredEnv(f"{name} must be a whole number of 1 or more, got {raw!r}.")
    return int(raw)


def _uploads(source: dict[str, str]) -> Uploads:
    raw_root = source.get("PRIVATE_MEDIA_ROOT", "").strip()
    root = Path(raw_root) if raw_root else BASE_DIR / "private_media"
    return Uploads(
        private_media_root=root if root.is_absolute() else BASE_DIR / root,
        max_bytes=_positive(source, "UPLOAD_MAX_BYTES", default=10 * 1024 * 1024),
        max_files_per_project=_positive(source, "UPLOAD_MAX_FILES_PER_PROJECT", default=10),
    )


def parse(source: dict[str, str]) -> Env:
    environment = source.get("DJANGO_ENV", "development").strip() or "development"
    if environment not in ENVIRONMENTS:
        raise ImproperlyConfiguredEnv(f"DJANGO_ENV must be one of {', '.join(ENVIRONMENTS)}.")
    production = environment == "production"

    debug = _bool(source, "DJANGO_DEBUG", default=False)
    if production and debug:
        raise ImproperlyConfiguredEnv("DJANGO_DEBUG must be false in production.")

    secret_key = _required(source, "DJANGO_SECRET_KEY")
    if production and (len(secret_key) < 50 or secret_key.startswith("change-me")):
        raise ImproperlyConfiguredEnv("DJANGO_SECRET_KEY must be a random value of at least 50 characters.")

    frontend_origins = tuple(
        _origin(origin, "FRONTEND_ORIGIN")
        for origin in _list(source, "FRONTEND_ORIGIN", "http://localhost:3000")
    )

    allowed_hosts = _list(source, "DJANGO_ALLOWED_HOSTS", "" if production else "localhost,127.0.0.1")
    if production and not allowed_hosts:
        raise ImproperlyConfiguredEnv("DJANGO_ALLOWED_HOSTS is required in production.")

    return Env(
        environment=environment,
        debug=debug,
        secret_key=secret_key,
        allowed_hosts=allowed_hosts,
        frontend_origins=frontend_origins,
        database=_database(_required(source, "DATABASE_URL")),
        clerk=_clerk(source, frontend_origins, production),
        stripe=_stripe(source, production),
        deposit_percent=_percent(source, "DEPOSIT_PERCENT", default=20),
        redis_url=_redis_url(source, production),
        uploads=_uploads(source),
        github=_github(source, production),
        repo_admin_require_mfa=_bool(source, "REPO_ADMIN_REQUIRE_MFA", False),
    )


def load() -> Env:
    # A local .env is a development convenience; real environments set variables directly.
    load_dotenv(BASE_DIR / ".env", override=False)
    return parse(dict(os.environ))
