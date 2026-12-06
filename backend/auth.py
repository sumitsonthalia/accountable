"""Checking Supabase access tokens (R-AUTH-4), and who the signed-in person is (R-AUTH-7).

Supabase signs each access token with its project's signing key. The backend checks the
signature against the project's public keys, which it fetches from
SUPABASE_URL/auth/v1/.well-known/jwks.json and keeps, fetching again when a token names a
key it hasn't seen (Supabase rotated its key). The person comes from the token's claims,
never from anything else in the request.

People are added only in Supabase's dashboard (R-AUTH-1), so any token Supabase signs is a
teammate's only while sign-ups are off there. The backend checks that when it starts
(R-AUTH-10).
"""

import json
import logging
import os
import threading
import time
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import jwt
from fastapi import HTTPException, Request

AUDIENCE = "authenticated"
ALGORITHMS = ("ES256", "RS256")
FETCH_TIMEOUT_SECONDS = 5
# An unknown key id fetches the keys again, but not more often than this, so tokens with
# made-up key ids can't make the backend call Supabase on every request.
REFETCH_SECONDS = 30
LEEWAY_SECONDS = 10

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Settings:
    """The two public Supabase settings, from the environment (R-RUN-1)."""

    supabase_url: str | None
    supabase_publishable_key: str | None

    @classmethod
    def from_env(cls) -> "Settings":
        def read(name: str) -> str | None:
            return os.environ.get(name, "").strip() or None

        url = read("SUPABASE_URL")
        return cls(url.rstrip("/") if url else None, read("SUPABASE_PUBLISHABLE_KEY"))

    def missing(self) -> list[str]:
        """The settings that aren't set, by their environment names."""
        return [
            name
            for name, value in (
                ("SUPABASE_URL", self.supabase_url),
                ("SUPABASE_PUBLISHABLE_KEY", self.supabase_publishable_key),
            )
            if not value
        ]

    @property
    def issuer(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def jwks_url(self) -> str:
        return f"{self.issuer}/.well-known/jwks.json"

    @property
    def auth_settings_url(self) -> str:
        return f"{self.issuer}/settings"


def fetch_keys(url: str) -> dict:
    """Supabase's public keys, as a JSON Web Key Set."""
    with urllib.request.urlopen(url, timeout=FETCH_TIMEOUT_SECONDS) as response:
        return json.load(response)


def fetch_auth_settings(settings: Settings) -> dict:
    """Supabase Auth's public settings, which say whether anyone can sign up."""
    request = urllib.request.Request(
        settings.auth_settings_url,
        headers={"apikey": settings.supabase_publishable_key or ""},
    )
    with urllib.request.urlopen(request, timeout=FETCH_TIMEOUT_SECONDS) as response:
        return json.load(response)


class SignUpsOpen(RuntimeError):
    """Supabase lets anyone sign up, so anyone could sign in (R-AUTH-10)."""


def check_sign_ups_closed(
    settings: Settings,
    fetch: Callable[[Settings], dict] = fetch_auth_settings,
) -> bool:
    """R-AUTH-10: raises SignUpsOpen when Supabase says anyone can sign up. Returns False,
    without raising, when Supabase can't be reached: sign-in can't work then either, and the
    backend shouldn't fail to start over a short drop in the connection."""
    try:
        answer = fetch(settings)
    except (OSError, ValueError):
        logger.warning(
            "Couldn't reach Supabase to check that sign-ups are off (R-AUTH-10)."
        )
        return False
    if answer.get("disable_signup") is not True:
        raise SignUpsOpen(
            "Accountable can't start: Supabase lets anyone sign up, and anyone who signs "
            'up could see and change every record. Turn off "Allow new users to sign up" '
            "in Supabase's dashboard (Authentication, Sign In / Providers)."
        )
    return True


class KeySet:
    """The public keys that tokens are checked against, by key id.

    `keys` gives a fixed key set, for tests; otherwise `fetch(url)` gets them, on first use
    and again when a token names a key id the set doesn't have.

    A known key id is answered at once, even while a fetch is under way: only requests that
    name an unknown key id wait for the fetch. A fetch that fails or brings no usable keys
    keeps the keys there were.
    """

    def __init__(
        self,
        url: str | None = None,
        keys: dict | None = None,
        fetch: Callable[[str], dict] = fetch_keys,
    ):
        self._url = url
        self._fetch = fetch
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at: float | None = None
        self._fetch_lock = threading.Lock()
        if keys is not None:
            self._keys = self._parse(keys)

    @staticmethod
    def _parse(keys: dict) -> dict[str, jwt.PyJWK]:
        parsed = {}
        for key in keys.get("keys", []):
            try:
                jwk = jwt.PyJWK(key)
            except jwt.PyJWTError:
                continue  # a key type or algorithm this backend doesn't check with
            if jwk.key_id:
                parsed[jwk.key_id] = jwk
        return parsed

    def get(self, key_id: str) -> jwt.PyJWK | None:
        key = self._keys.get(key_id)
        if key is not None or self._url is None:
            return key
        with self._fetch_lock:
            key = self._keys.get(key_id)  # another request may have just fetched it
            if key is not None:
                return key
            recently = (
                self._fetched_at is not None
                and time.monotonic() - self._fetched_at < REFETCH_SECONDS
            )
            if recently:
                return None
            self._fetched_at = time.monotonic()
            fetched = self._parse(self._fetch(self._url))
            if fetched:
                self._keys = fetched
            return self._keys.get(key_id)


def person_name(claims: dict) -> str:
    """R-AUTH-7: the display name set in Supabase's dashboard, else full_name or name,
    else the email. The name comes from user_metadata, which a signed-in person can change
    for themselves, so only the email, which Supabase sets, says for sure who they are."""
    metadata = claims.get("user_metadata") or {}
    for key in ("display_name", "full_name", "name"):
        value = metadata.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return str(claims.get("email") or "")


def _refuse() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="Sign in to continue",
        headers={"WWW-Authenticate": "Bearer"},
    )


class Authenticator:
    """Turns an Authorization header into the signed-in person, or refuses with a 401."""

    def __init__(self, settings: Settings, keys: KeySet | None = None):
        self.settings = settings
        self.keys = keys or KeySet(settings.jwks_url if settings.supabase_url else None)

    def claims(self, token: str) -> dict[str, Any]:
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as error:
            raise _refuse() from error
        algorithm, key_id = header.get("alg"), header.get("kid")
        if algorithm not in ALGORITHMS or not isinstance(key_id, str):
            raise _refuse()
        try:
            key = self.keys.get(key_id)
        except (OSError, ValueError) as error:  # no keys: Supabase down, or bad JSON
            raise _refuse() from error
        if key is None:
            raise _refuse()
        try:
            return jwt.decode(
                token,
                key.key,
                algorithms=[algorithm],
                audience=AUDIENCE,
                issuer=self.settings.issuer,
                leeway=LEEWAY_SECONDS,
                options={"require": ["exp", "sub", "aud", "iss"]},
            )
        except jwt.PyJWTError as error:
            raise _refuse() from error

    def user(self, authorization: str | None) -> dict[str, str]:
        scheme, _, token = (authorization or "").partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            raise _refuse()
        claims = self.claims(token.strip())
        email = claims.get("email")
        if not isinstance(email, str) or not email:
            raise _refuse()
        return {"id": str(claims["sub"]), "email": email, "name": person_name(claims)}


def current_user(request: Request) -> dict[str, str]:
    """The FastAPI dependency: the signed-in person, {id, email, name}, or a 401."""
    authenticator: Authenticator = request.app.state.authenticator
    return authenticator.user(request.headers.get("authorization"))
