import asyncio
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from backend.app.api.live_matches import list_live_matches
from backend.app.services import openai_service
from backend.app.services import supabase_service
from backend.app.tasks import live_sync


@pytest.fixture(autouse=True)
def restore_sync_state():
    original = deepcopy(live_sync.sync_state)
    yield
    live_sync.sync_state.clear()
    live_sync.sync_state.update(original)


def _fixture():
    return {
        "fixture": {
            "id": 77,
            "status": {"short": "2H", "elapsed": 62},
        },
        "teams": {
            "home": {"name": "North City"},
            "away": {"name": "South United"},
        },
        "goals": {"home": 2, "away": 1},
        "league": {"name": "Premier League"},
    }


def test_sync_normalizes_live_matches_and_generates_openai_update(monkeypatch):
    monkeypatch.setattr(live_sync, "fetch_external_live_matches", AsyncMock(return_value=[_fixture()]))
    persist_updates = Mock(return_value=1)
    monkeypatch.setattr(live_sync, "upsert_live_match_updates", persist_updates)
    monkeypatch.setattr(live_sync, "log_sync_event", lambda *_args: None)
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_BASE_URL", "https://football.example")
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_KEY", "test-key")
    monkeypatch.setattr(live_sync.settings, "OPENAI_API_KEY", "test-key")
    generate_update = AsyncMock(return_value={"77": "North City leads South United 2-1."})
    monkeypatch.setattr(live_sync.asyncio, "to_thread", generate_update)

    asyncio.run(live_sync.run_single_sync())

    live_match = live_sync.sync_state["live_matches"][0]
    assert {key: live_match[key] for key in (
        "match_id", "home_team", "away_team", "home_score", "away_score",
        "status", "minute", "league",
    )} == {
        "match_id": "77",
        "home_team": "North City",
        "away_team": "South United",
        "home_score": 2,
        "away_score": 1,
        "status": "2H",
        "minute": 62,
        "league": "Premier League",
    }
    assert live_match["ai_summary"] == "North City leads South United 2-1."
    assert live_match["ai_generated_at"]
    assert live_match["provider_updated_at"]
    assert live_sync.sync_state["ai_update"]["status"] == "ready"
    assert "North City leads South United 2-1." in live_sync.sync_state["ai_update"]["analysis"]
    assert live_sync.sync_state["database_update"]["ai_saved"] == 1
    assert persist_updates.call_count == 2
    generate_update.assert_awaited_once()


def test_sync_skips_openai_when_no_live_fixtures_exist(monkeypatch):
    monkeypatch.setattr(live_sync, "fetch_external_live_matches", AsyncMock(return_value=[]))
    monkeypatch.setattr(live_sync, "upsert_live_match_updates", Mock(return_value=0))
    monkeypatch.setattr(live_sync, "get_live_matches_from_db", lambda: [])
    monkeypatch.setattr(live_sync, "log_sync_event", lambda *_args: None)
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_BASE_URL", "")
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_KEY", "")
    generate_update = AsyncMock()
    monkeypatch.setattr(live_sync.asyncio, "to_thread", generate_update)

    asyncio.run(live_sync.run_single_sync())

    assert live_sync.sync_state["ai_update"]["status"] == "provider_unconfigured"
    generate_update.assert_not_awaited()


def test_sync_reports_missing_openai_key_for_active_matches(monkeypatch):
    monkeypatch.setattr(live_sync, "fetch_external_live_matches", AsyncMock(return_value=[_fixture()]))
    monkeypatch.setattr(live_sync, "upsert_live_match_updates", Mock(return_value=1))
    monkeypatch.setattr(live_sync, "log_sync_event", lambda *_args: None)
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_BASE_URL", "https://football.example")
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_KEY", "test-key")
    monkeypatch.setattr(live_sync.settings, "OPENAI_API_KEY", "")
    generate_update = AsyncMock()
    monkeypatch.setattr(live_sync.asyncio, "to_thread", generate_update)

    asyncio.run(live_sync.run_single_sync())

    assert live_sync.sync_state["ai_update"]["status"] == "unconfigured"
    assert "OPENAI_API_KEY" in live_sync.sync_state["ai_update"]["error"]
    generate_update.assert_not_awaited()


def test_live_matches_endpoint_includes_the_latest_ai_update(monkeypatch):
    match = {"home_team": "North City", "away_team": "South United"}
    update = {"status": "ready", "analysis": "Latest briefing"}
    monkeypatch.setitem(live_sync.sync_state, "live_matches", [match])
    monkeypatch.setitem(live_sync.sync_state, "ai_update", update)
    database_update = {"status": "saved"}
    monkeypatch.setitem(live_sync.sync_state, "database_update", database_update)

    response = asyncio.run(list_live_matches())

    assert response["matches"] == [match]
    assert response["database_update"] == database_update
    assert response["ai_update"] == update


def test_openai_live_briefing_receives_timestamped_match_data(monkeypatch):
    observed = {}

    def fake_reply(message, language, context):
        observed.update(message=message, language=language, context=context)
        return '{"updates":[{"match_id":"77","summary":"North City leads South United 2-1."}]}'

    monkeypatch.setattr(openai_service, "generate_football_reply", fake_reply)
    match = {
        "match_id": "77",
        "home_team": "North City",
        "away_team": "South United",
        "home_score": 2,
        "away_score": 1,
    }

    reply = openai_service.generate_live_match_update([match])

    assert reply == {"77": "North City leads South United 2-1."}
    assert observed["language"] == "en"
    assert "do not change or" in observed["message"]
    assert '"checked_at"' in observed["context"]
    assert '"North City"' in observed["context"]


def test_supabase_live_matches_include_recent_provider_and_ai_data(monkeypatch):
    class Query:
        def select(self, fields):
            self.fields = fields
            return self

        def gte(self, column, value):
            self.column = column
            self.value = value
            return self

        def order(self, column, desc=False):
            self.order_by = column
            self.desc = desc
            return self

        def execute(self):
            return SimpleNamespace(data=[{
                "provider_match_id": "match-1",
                "home_team": "North City",
                "away_team": "South United",
                "league": "Premier League",
                "home_score": 2,
                "away_score": 1,
                "status": "second_half",
                "minute": 62,
                "ai_summary": "North City leads 2-1.",
                "ai_generated_at": "2027-01-01T10:00:00+00:00",
                "provider_updated_at": "2027-01-01T10:00:00+00:00",
            }])

    class Client:
        def table(self, name):
            assert name == "ai_live_match_updates"
            return Query()

    monkeypatch.setattr(supabase_service, "get_supabase", lambda: Client())

    matches = supabase_service.get_live_matches_from_db()

    assert matches == [{
        "match_id": "match-1",
        "home_team": "North City",
        "away_team": "South United",
        "home_score": 2,
        "away_score": 1,
        "status": "second_half",
        "minute": 62,
        "league": "Premier League",
        "ai_summary": "North City leads 2-1.",
        "ai_generated_at": "2027-01-01T10:00:00+00:00",
        "provider_updated_at": "2027-01-01T10:00:00+00:00",
    }]


def test_upsert_live_matches_uses_provider_id_and_persists_ai_fields(monkeypatch):
    observed = {}

    class Query:
        def upsert(self, rows, on_conflict):
            observed["rows"] = rows
            observed["on_conflict"] = on_conflict
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    class Client:
        def table(self, name):
            assert name == "ai_live_match_updates"
            return Query()

    monkeypatch.setattr(supabase_service, "get_supabase", lambda: Client())

    saved = supabase_service.upsert_live_match_updates([{
        "match_id": "77",
        "home_team": "North City",
        "away_team": "South United",
        "league": "Premier League",
        "home_score": 2,
        "away_score": 1,
        "status": "2H",
        "minute": 62,
        "ai_summary": "North City leads South United 2-1.",
        "ai_generated_at": "2027-01-01T10:00:00+00:00",
        "provider_updated_at": "2027-01-01T10:00:00+00:00",
    }])

    assert saved == 1
    assert observed["on_conflict"] == "provider_match_id"
    assert observed["rows"][0]["provider_match_id"] == "77"
    assert observed["rows"][0]["status"] == "2H"
    assert observed["rows"][0]["ai_summary"] == "North City leads South United 2-1."


def test_openai_live_update_rejects_missing_match_summaries(monkeypatch):
    monkeypatch.setattr(
        openai_service,
        "generate_football_reply",
        lambda *_args, **_kwargs: '{"updates":[]}',
    )
    with pytest.raises(ValueError, match="every live match"):
        openai_service.generate_live_match_update([{
            "match_id": "77",
            "home_team": "North City",
            "away_team": "South United",
        }])
