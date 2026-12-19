"""Shared API test fixtures: a seeded template DB copied per test, fixed clock."""

from __future__ import annotations

import shutil
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.db import Base, get_db, make_engine
from app.deps import get_now
from app.main import create_app
from app.seed import seed

# Wednesday 2026-12-16 12:00 IST (06:30 UTC).
NOW = datetime(2026, 12, 16, 6, 30)


@pytest.fixture(scope="session")
def seed_template(tmp_path_factory):
    path = tmp_path_factory.mktemp("template") / "template.db"
    engine = make_engine(f"sqlite:///{path}")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        seed(session, NOW)
    engine.dispose()
    return path


@pytest.fixture()
def engine(seed_template, tmp_path):
    db_path = tmp_path / "test.db"
    shutil.copyfile(seed_template, db_path)
    eng = make_engine(f"sqlite:///{db_path}")
    yield eng
    eng.dispose()


@pytest.fixture()
def db(engine):
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    session = factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(engine):
    app = create_app()
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def override_get_db():
        session = factory()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_now] = lambda: NOW
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def aarav(client):
    """Verify Aarav's seeded college email and return (token, headers, student)."""
    response = client.post(
        "/api/auth/verify-email",
        json={"campus_id": 1, "email": "aarav@dronacharya.edu.example"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    token = body["token"]
    return token, {"Authorization": f"Bearer {token}"}, body["student"]
