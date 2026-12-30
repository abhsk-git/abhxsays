import os
import uuid
from pathlib import Path

TEST_ROOT = Path("/tmp/abhxsays-test")
TEST_ROOT.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("DATABASE_URL", f"sqlite:///{TEST_ROOT / 'test.db'}")
os.environ.setdefault("SESSION_SECRET", "test-session-secret")
os.environ.setdefault("ADMIN_USERNAME", "test-admin")
os.environ.setdefault("ADMIN_PASSWORD", "test-admin-password")
os.environ.setdefault("UPLOAD_DIR", str(TEST_ROOT / "uploads"))

from fastapi.testclient import TestClient
import pytest

from app.main import Base, engine, app

Base.metadata.create_all(engine)


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_health_includes_security_headers(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"


def test_public_intro_post_is_available(client):
    response = client.get("/api/posts")
    assert response.status_code == 200
    assert any(post["slug"] == "a-brief-note-on-space" for post in response.json())


def test_login_rate_limit_blocks_repeated_failures(client):
    headers = {"X-Real-IP": f"198.51.100.{uuid.uuid4().int % 250 + 1}"}
    for _ in range(5):
        response = client.post(
            "/api/auth/login",
            json={"username": "test-admin", "password": "wrong-password"},
            headers=headers,
        )
        assert response.status_code == 401
    response = client.post(
        "/api/auth/login",
        json={"username": "test-admin", "password": "wrong-password"},
        headers=headers,
    )
    assert response.status_code == 429
    assert "retry-after" in response.headers


def test_password_change_requires_authentication(client):
    response = client.post(
        "/api/auth/password",
        json={"current_password": "test-admin-password", "new_password": "new-test-password-123"},
    )
    assert response.status_code == 401
