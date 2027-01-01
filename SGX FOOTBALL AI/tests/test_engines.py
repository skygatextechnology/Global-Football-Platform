from backend.app.engines.prediction_engine import (
    elo_match_probabilities,
    ensemble_probabilities,
    poisson_match_probabilities,
)


def test_poisson_probabilities_sum_near_100():
    probs = poisson_match_probabilities(1.8, 1.1)
    total = probs["home_win"] + probs["draw"] + probs["away_win"]
    assert 99.0 <= total <= 101.0


def test_elo_and_ensemble_bounds():
    elo = elo_match_probabilities(1700, 1550)
    ens = ensemble_probabilities(1.6, 1.2, 1700, 1550)
    assert elo["home_win"] > elo["away_win"]
    assert 0 <= ens["draw"] <= 100