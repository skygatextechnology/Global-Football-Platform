from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["service"] == "SGX FOOTBALL AI"


def test_fan_rooms_endpoint():
    res = client.get("/api/fan-rooms")
    assert res.status_code == 200
    assert len(res.json()["rooms"]) >= 1