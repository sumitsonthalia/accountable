"""B-SERVE: the backend serves the built frontend, the way Render runs it (R-RUN-8)."""

import pytest

from backend import auth
from backend.app import create_app
from backend.tests.conftest import PUBLIC_JWKS, SETTINGS, client_for, fresh_db

PAGE = "<!doctype html><title>Accountable</title>"


@pytest.fixture
def served(tmp_path, template_db):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text(PAGE)
    (dist / "assets" / "app.js").write_text("console.log('app')")
    (tmp_path / "secret.txt").write_text("outside dist")
    app = create_app(
        fresh_db(template_db, tmp_path / "serve.db"),
        settings=SETTINGS,
        keys=auth.KeySet(keys=PUBLIC_JWKS),
        frontend_dir=dist,
    )
    with client_for(app, token=None) as client:
        yield client


@pytest.mark.parametrize("path", ["/", "/deals/12", "/organizations", "/no/such/page"])
def test_any_page_gets_index_html(served, path):
    response = served.get(path)
    assert response.status_code == 200
    assert response.text == PAGE
    assert response.headers["content-type"].startswith("text/html")


def test_assets_are_served_as_files(served):
    response = served.get("/assets/app.js")
    assert response.status_code == 200
    assert response.text == "console.log('app')"


def test_a_path_outside_dist_gets_the_page_not_the_file(served):
    assert served.get("/../secret.txt").text == PAGE
    assert served.get("/%2e%2e/secret.txt").text == PAGE


def test_api_paths_never_fall_through_to_the_page(served):
    assert served.get("/api/unknown").status_code == 401
    assert served.get("/api/deals").status_code == 401
    assert served.get("/api/config").status_code == 200


def test_without_a_built_frontend_only_the_api_answers(tmp_path, template_db):
    app = create_app(
        fresh_db(template_db, tmp_path / "nodist.db"),
        settings=SETTINGS,
        keys=auth.KeySet(keys=PUBLIC_JWKS),
        frontend_dir=tmp_path / "missing",
    )
    with client_for(app, token=None) as client:
        assert client.get("/").status_code == 404
