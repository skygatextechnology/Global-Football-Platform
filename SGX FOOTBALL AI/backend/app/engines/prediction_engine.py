import math


def _poisson_pmf(k: int, lam: float) -> float:
    return (math.exp(-lam) * (lam ** k)) / math.factorial(k)


def poisson_match_probabilities(home_xg: float, away_xg: float, max_goals: int = 8) -> dict[str, float]:
    home_win = draw = away_win = 0.0
    for h in range(max_goals + 1):
        ph = _poisson_pmf(h, max(home_xg, 0.05))
        for a in range(max_goals + 1):
            pa = _poisson_pmf(a, max(away_xg, 0.05))
            p = ph * pa
            if h > a:
                home_win += p
            elif h == a:
                draw += p
            else:
                away_win += p
    return {
        "home_win": round(home_win * 100, 2),
        "draw": round(draw * 100, 2),
        "away_win": round(away_win * 100, 2),
    }


def elo_match_probabilities(home_elo: float, away_elo: float, home_advantage: float = 65.0) -> dict[str, float]:
    diff = (home_elo + home_advantage) - away_elo
    home_expected = 1.0 / (1.0 + 10.0 ** (-diff / 400.0))
    away_expected = 1.0 - home_expected
    draw_prob = max(0.05, 0.28 * math.exp(-((home_elo - away_elo) ** 2) / (2 * 220 ** 2)))
    scale = (1.0 - draw_prob) / max(home_expected + away_expected, 1e-9)
    return {
        "home_win": round(home_expected * scale * 100, 2),
        "draw": round(draw_prob * 100, 2),
        "away_win": round(away_expected * scale * 100, 2),
    }


def ensemble_probabilities(
    home_xg: float,
    away_xg: float,
    home_elo: float = 1500.0,
    away_elo: float = 1500.0,
) -> dict[str, float]:
    p_pois = poisson_match_probabilities(home_xg, away_xg)
    p_elo = elo_match_probabilities(home_elo, away_elo)
    return {
        "home_win": round(0.55 * p_pois["home_win"] + 0.45 * p_elo["home_win"], 2),
        "draw": round(0.55 * p_pois["draw"] + 0.45 * p_elo["draw"], 2),
        "away_win": round(0.55 * p_pois["away_win"] + 0.45 * p_elo["away_win"], 2),
    }