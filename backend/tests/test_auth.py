"""B-AUTH, B-SIGNEDOUT, B-HOSTS, B-STARTUP and B-ENV: tokens, signed-out requests, the
allowed hosts, the settings the backend needs, and tests never reaching Supabase."""

import os
import re
import threading
import urllib.error

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.routing import APIRoute
from jwt.algorithms import ECAlgorithm

from backend import auth
from backend.app import MissingSettings, create_app
from backend.tests.conftest import (
    DANA,
    DANA_NAME,
    KEY_ID,
    PUBLIC_JWKS,
    REAL_FETCH_AUTH_SETTINGS,
    SETTINGS,
    app_for,
    bearer,
    client_for,
    fresh_db,
    make_token,
)

# ---------------------------------------------------------------- B-AUTH


def test_a_valid_token_gives_the_signed_in_person(client):
    made = client.post("/api/organizations", json={"name": "Acme"}).json()
    assert made["created_by"] == {
        "id": DANA["id"],
        "name": DANA_NAME,
        "email": DANA["email"],
    }


def _other_key():
    return ec.generate_private_key(ec.SECP256R1())


@pytest.mark.parametrize(
    ("label", "headers"),
    [
        ("missing", dict),
        ("not bearer", lambda: {"Authorization": f"Basic {make_token()}"}),
        ("empty bearer", lambda: {"Authorization": "Bearer "}),
        ("malformed", lambda: bearer("not-a-token")),
        ("expired", lambda: bearer(make_token(expires_in=-120))),
        ("wrongly signed", lambda: bearer(make_token(key=_other_key()))),
        ("unknown key", lambda: bearer(make_token(kid="someone-elses"))),
        (
            "wrong issuer",
            lambda: bearer(make_token(iss="https://evil.example/auth/v1")),
        ),
        ("wrong audience", lambda: bearer(make_token(aud="anon"))),
        ("no email", lambda: bearer(make_token(email=None))),
    ],
)
def test_a_bad_token_is_refused_with_401(anonymous_client, label, headers):
    response = anonymous_client.get("/api/meta", headers=headers())
    assert response.status_code == 401, label
    assert response.headers["www-authenticate"] == "Bearer"
    assert response.json() == {"detail": "Sign in to continue"}


def test_a_token_signed_with_a_shared_secret_is_refused(anonymous_client):
    """Only the project's public keys sign tokens: HS256 with any secret is refused."""
    forged = jwt.encode(
        {"sub": "x", "email": "x@x.com", "aud": "authenticated"},
        "a-shared-secret-of-at-least-32-bytes",
        algorithm="HS256",
        headers={"kid": KEY_ID},
    )
    assert anonymous_client.get("/api/meta", headers=bearer(forged)).status_code == 401


def test_a_user_id_in_the_body_is_ignored(client):
    made = client.post(
        "/api/organizations",
        json={"name": "Acme", "created_by": "someone-else", "updated_by": "x"},
    ).json()
    assert made["created_by"]["id"] == DANA["id"]
    assert made["updated_by"]["id"] == DANA["id"]


def _rotated():
    key = _other_key()
    jwk = {
        **ECAlgorithm.to_jwk(key.public_key(), as_dict=True),
        "kid": "rotated",
        "alg": "ES256",
    }
    return key, {"keys": [*PUBLIC_JWKS["keys"], jwk]}


def test_an_unknown_key_id_fetches_the_keys_again_once(
    tmp_path, template_db, monkeypatch
):
    monkeypatch.setattr(auth, "REFETCH_SECONDS", 0)
    key, rotated = _rotated()
    answers = [PUBLIC_JWKS, rotated]
    fetched: list[str] = []

    def fetch(url: str) -> dict:
        fetched.append(url)
        return answers[min(len(fetched), len(answers)) - 1]

    keys = auth.KeySet("http://supabase.invalid/keys", fetch=fetch)
    app = app_for(fresh_db(template_db, tmp_path / "keys.db"), keys=keys)
    with client_for(app, token=None) as client:
        assert client.get("/api/meta", headers=bearer(make_token())).status_code == 200
        assert len(fetched) == 1
        assert client.get("/api/meta", headers=bearer(make_token())).status_code == 200
        assert len(fetched) == 1  # a known key: no fetch
        new = make_token(key=key, kid="rotated")
        assert client.get("/api/meta", headers=bearer(new)).status_code == 200
        assert len(fetched) == 2  # Supabase rotated its key: fetched once more


def test_unknown_key_ids_dont_fetch_on_every_request(monkeypatch):
    fetched: list[str] = []

    def fetch(url: str) -> dict:
        fetched.append(url)
        return PUBLIC_JWKS

    keys = auth.KeySet("http://supabase.invalid/keys", fetch=fetch)
    for n in range(5):
        assert keys.get(f"made-up-{n}") is None
    assert len(fetched) == 1


def test_supabase_unreachable_for_its_keys_is_401_not_500(tmp_path, template_db):
    def fetch(url: str) -> dict:
        raise urllib.error.URLError("no network")

    keys = auth.KeySet("http://supabase.invalid/keys", fetch=fetch)
    app = app_for(fresh_db(template_db, tmp_path / "down.db"), keys=keys)
    with client_for(app) as client:
        assert client.get("/api/meta").status_code == 401


def test_keys_of_a_kind_the_backend_cant_use_are_skipped():
    keys = auth.KeySet(
        keys={"keys": [{"kty": "unknown", "kid": "x"}, *PUBLIC_JWKS["keys"]]}
    )
    assert keys.get("x") is None
    assert keys.get(KEY_ID) is not None


@pytest.mark.parametrize(
    ("metadata", "name"),
    [
        ({"display_name": "Dana Lee", "full_name": "D", "name": "N"}, "Dana Lee"),
        ({"display_name": "  ", "full_name": "Dana Full"}, "Dana Full"),
        ({"name": "Dana Name"}, "Dana Name"),
        ({}, "dana@acme.com"),
        (None, "dana@acme.com"),
    ],
)
def test_the_name_rule(metadata, name):
    claims = {"email": "dana@acme.com", "user_metadata": metadata}
    assert auth.person_name(claims) == name


# ---------------------------------------------------------------- B-SIGNEDOUT


def _example_path(path: str) -> str:
    return re.sub(r"\{rest:path\}", "anything", re.sub(r"\{[a-z_]+\}", "1", path))


def _routes(routes: list) -> list[APIRoute]:
    """Every APIRoute, including those in routers the app includes."""
    found = []
    for route in routes:
        if isinstance(route, APIRoute):
            found.append(route)
        elif hasattr(route, "original_router"):
            found.extend(_routes(route.original_router.routes))
    return found


def test_every_api_route_refuses_when_signed_out(anonymous_client):
    app = anonymous_client.app
    routes = [
        (method, route.path)
        for route in _routes(app.routes)  # type: ignore[attr-defined]
        if route.path.startswith("/api") and route.path != "/api/config"
        for method in route.methods or ()
    ]
    assert len(routes) >= 25
    for method, path in routes:
        response = anonymous_client.request(method, _example_path(path), json={})
        assert response.status_code == 401, (method, path, response.text)


def test_config_answers_signed_out_with_only_the_public_values(anonymous_client):
    response = anonymous_client.get("/api/config")
    assert response.status_code == 200
    assert response.json() == {
        "supabase_url": "http://supabase.invalid",
        "supabase_publishable_key": "test-publishable-key",
    }


def test_an_unknown_api_path_is_404_signed_in(client):
    assert client.get("/api/nothing-here").status_code == 404


# ---------------------------------------------------------------- B-HOSTS


def test_local_hosts_are_allowed_and_others_refused(client):
    assert client.get("/api/meta").status_code == 200
    assert (
        client.get("/api/meta", headers={"host": "127.0.0.1:8000"}).status_code == 200
    )
    assert client.get("/api/meta", headers={"host": "evil.example"}).status_code == 400
    assert (
        client.get(
            "/api/meta", headers={"host": "accountable.onrender.com"}
        ).status_code
        == 400
    )


def test_renders_host_is_allowed_only_when_render_names_it(
    tmp_path, template_db, monkeypatch
):
    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "accountable.onrender.com")
    app = app_for(fresh_db(template_db, tmp_path / "render.db"))
    with client_for(app) as client:
        host = {"host": "accountable.onrender.com"}
        assert client.get("/api/meta", headers=host).status_code == 200
        assert (
            client.get("/api/meta", headers={"host": "other.onrender.com"}).status_code
            == 400
        )


# ---------------------------------------------------------------- B-STARTUP


@pytest.mark.parametrize(
    ("settings", "named", "not_named"),
    [
        (
            auth.Settings(None, "key"),
            "SUPABASE_URL",
            "SUPABASE_PUBLISHABLE_KEY",
        ),
        (
            auth.Settings("http://supabase.invalid", None),
            "SUPABASE_PUBLISHABLE_KEY",
            "SUPABASE_URL ",
        ),
    ],
)
def test_the_app_wont_start_without_a_setting(
    tmp_path, template_db, settings, named, not_named
):
    app = create_app(fresh_db(template_db, tmp_path / "x.db"), settings=settings)
    with pytest.raises(MissingSettings) as refused, client_for(app):
        pass
    assert named in str(refused.value)
    assert not_named not in str(refused.value)


def test_settings_come_from_the_environment(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", " https://abc.supabase.co/ ")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x")
    settings = auth.Settings.from_env()
    assert settings == auth.Settings("https://abc.supabase.co", "sb_publishable_x")
    assert settings.jwks_url == "https://abc.supabase.co/auth/v1/.well-known/jwks.json"
    monkeypatch.setenv("SUPABASE_URL", "")
    assert auth.Settings.from_env().missing() == ["SUPABASE_URL"]


# ---------------------------------------------------------------- B-ENV


def test_the_environment_was_cleared_before_the_app_was_imported():
    for name in ("DATABASE_URL", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"):
        assert name not in os.environ


def test_unreachable_settings_in_the_environment_are_never_used(
    tmp_path, template_db, monkeypatch
):
    monkeypatch.setenv("DATABASE_URL", "postgresql://nobody:x@203.0.113.1:5432/none")
    monkeypatch.setenv("SUPABASE_URL", "https://203.0.113.1")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "leaked")
    path = fresh_db(template_db, tmp_path / "env.db")
    with client_for(app_for(path)) as client:
        assert (
            client.post("/api/organizations", json={"name": "Local"}).status_code == 201
        )
        assert client.get("/api/config").json()["supabase_url"] == SETTINGS.supabase_url
    assert path.stat().st_size > 0


# ---------------------------------------------------------------- R-AUTH-10: sign-ups off


def test_the_app_wont_start_while_anyone_can_sign_up(
    tmp_path, template_db, monkeypatch
):
    monkeypatch.setattr(
        auth, "fetch_auth_settings", lambda _settings: {"disable_signup": False}
    )
    app = app_for(fresh_db(template_db, tmp_path / "open.db"))
    with pytest.raises(auth.SignUpsOpen) as refused, client_for(app):
        pass
    assert "Allow new users to sign up" in str(refused.value)


@pytest.mark.parametrize("answer", [{}, {"disable_signup": "true"}, {"x": 1}])
def test_anything_but_sign_ups_plainly_off_counts_as_open(answer):
    with pytest.raises(auth.SignUpsOpen):
        auth.check_sign_ups_closed(SETTINGS, lambda _settings: answer)


def test_sign_ups_off_passes():
    assert auth.check_sign_ups_closed(
        SETTINGS, lambda _settings: {"disable_signup": True}
    )


def test_supabase_unreachable_at_start_doesnt_stop_the_app(
    tmp_path, template_db, monkeypatch, caplog
):
    def down(_settings):
        raise urllib.error.URLError("no network")

    monkeypatch.setattr(auth, "fetch_auth_settings", down)
    assert auth.check_sign_ups_closed(SETTINGS, down) is False
    assert "sign-ups are off" in caplog.text
    app = app_for(fresh_db(template_db, tmp_path / "down-at-start.db"))
    with client_for(app) as client:
        assert client.get("/api/meta").status_code == 200


def test_the_settings_request_names_the_publishable_key(monkeypatch):
    seen = {}

    class Answer:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def read(self):
            return b'{"disable_signup": true}'

    def urlopen(request, timeout):
        seen["url"], seen["key"] = request.full_url, request.get_header("Apikey")
        return Answer()

    monkeypatch.setattr(auth.urllib.request, "urlopen", urlopen)
    assert REAL_FETCH_AUTH_SETTINGS(SETTINGS) == {"disable_signup": True}
    assert seen == {
        "url": "http://supabase.invalid/auth/v1/settings",
        "key": "test-publishable-key",
    }


# ---------------------------------------------------------------- fetching keys


def test_a_failed_or_empty_fetch_keeps_the_keys_there_were(monkeypatch):
    monkeypatch.setattr(auth, "REFETCH_SECONDS", 0)
    answers: list = [PUBLIC_JWKS, {"keys": []}, urllib.error.URLError("down")]

    def fetch(url: str) -> dict:
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    keys = auth.KeySet("http://supabase.invalid/keys", fetch=fetch)
    assert keys.get(KEY_ID) is not None
    assert keys.get("unknown") is None  # fetched again: no keys came back
    with pytest.raises(urllib.error.URLError):
        keys.get("unknown")  # fetched again: Supabase down
    assert keys.get(KEY_ID) is not None


def test_a_known_key_is_answered_while_a_fetch_is_under_way():
    started, release = threading.Event(), threading.Event()
    first = [True]

    def fetch(url: str) -> dict:
        if first[0]:
            first[0] = False
            return PUBLIC_JWKS
        started.set()
        release.wait(5)
        return PUBLIC_JWKS

    keys = auth.KeySet("http://supabase.invalid/keys", fetch=fetch)
    assert keys.get(KEY_ID) is not None
    keys._fetched_at = None  # let the unknown key id fetch again
    slow = threading.Thread(target=keys.get, args=("unknown",))
    slow.start()
    assert started.wait(5)
    try:
        assert keys.get(KEY_ID) is not None  # not held up by the slow fetch
    finally:
        release.set()
        slow.join(5)
