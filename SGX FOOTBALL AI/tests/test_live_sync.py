import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.app.api.live_matches import list_live_matches
from backend.app.services import openai_service
from backend.app.services import supabase_service
from backend.app.tasks import live_sync


@pytest.fixture(autouse=True)
def restore_sync_state():
    original = dict(live_sync.sync_state)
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
    monkeypatch.setattr(live_sync, "upsert_match_if_changed", lambda *_args: True)
    monkeypatch.setattr(live_sync, "log_sync_event", lambda *_args: None)
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_BASE_URL", "https://football.example")
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_KEY", "test-key")
    monkeypatch.setattr(live_sync.settings, "OPENAI_API_KEY", "test-key")
    generate_update = AsyncMock(return_value="North City leads South United 2–1.")
    monkeypatch.setattr(live_sync.asyncio, "to_thread", generate_update)

    asyncio.run(live_sync.run_single_sync())

    assert live_sync.sync_state["live_matches"] == [{
        "match_id": "77",
        "home_team": "North City",
        "away_team": "South United",
        "home_score": 2,
        "away_score": 1,
        "status": "2H",
        "minute": 62,
        "league": "Premier League",
    }]
    assert live_sync.sync_state["ai_update"]["status"] == "ready"
    assert live_sync.sync_state["ai_update"]["analysis"] == "North City leads South United 2–1."
    generate_update.assert_awaited_once()


def test_sync_skips_openai_when_no_live_fixtures_exist(monkeypatch):
    monkeypatch.setattr(live_sync, "fetch_external_live_matches", AsyncMock(return_value=[]))
    monkeypatch.setattr(live_sync, "upsert_match_if_changed", lambda *_args: False)
    monkeypatch.setattr(live_sync, "get_live_matches_from_db", lambda: [])
    monkeypatch.setattr(live_sync, "log_sync_event", lambda *_args: None)
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_BASE_URL", "")
    monkeypatch.setattr(live_sync.settings, "FOOTBALL_API_KEY", "")
    generate_update = AsyncMock()
    monkeypatch.setattr(live_sync.asyncio, "to_thread", generate_update)

    asyncio.run(live_sync.run_single_sync())

    assert live_sync.sync_state["ai_update"]["status"] == "no_live_matches"
    generate_update.assert_not_awaited()


def test_sync_reports_missing_openai_key_for_active_matches(monkeypatch):
    monkeypatch.setattr(live_sync, "fetch_external_live_matches", AsyncMock(return_value=[_fixture()]))
    monkeypatch.setattr(live_sync, "upsert_match_if_changed", lambda *_args: False)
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

    response = asyncio.run(list_live_matches())

    assert response["matches"] == [match]
    assert response["ai_update"] == update


def test_openai_live_briefing_receives_timestamped_match_data(monkeypatch):
    observed = {}

    def fake_reply(message, language, context):
        observed.update(message=message, language=language, context=context)
        return "Live briefing"

    monkeypatch.setattr(openai_service, "generate_football_reply", fake_reply)
    match = {"home_team": "North City", "away_team": "South United", "home_score": 2, "away_score": 1}

    reply = openai_service.generate_live_match_update([match])

    assert reply == "Live briefing"
    assert observed["language"] == "en"
    assert "exact score" in observed["message"]
    assert '"checked_at"' in observed["context"]
    assert '"North City"' in observed["context"]


def test_supabase_live_matches_include_joined_teams_and_current_scores(monkeypatch):
    class Query:
        def select(self, fields):
            self.fields = fields
            return self

        def in_(self, column, values):
            self.column = column
            self.values = values
            return self

        def execute(self):
            return SimpleNamespace(data=[{
                "id": "match-1",
                "status": "second_half",
                "elapsed_minutes": 62,
                "home_team": {"name_en": "North City"},
                "away_team": {"name_en": "South United"},
                "competitions": {"name_en": "Premier League"},
                "match_scores": {"home_current_score": 2, "away_current_score": 1},
            }])

    class Client:
        def table(self, name):
            assert name == "matches"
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
    }]
