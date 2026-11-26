"""Content-based food suggestions that fill today's remaining nutrient gaps."""

from __future__ import annotations

import numpy as np
import pandas as pd

from .nutrition import NUTRIENTS, filter_foods


def recommend(
    foods: pd.DataFrame,
    remaining: dict[str, float],
    targets: dict[str, float],
    diet: str,
    allergies: list[str] | tuple[str, ...] = (),
    prefer_low_gi: bool = False,
    top_n: int = 8,
) -> pd.DataFrame:
    """Score each allowed food (one typical serving) by how well it fills the remaining gaps.

    Score = Σ w_n · min(serving_n, remaining_n) / target_n  − penalty for overshooting calories.
    Weights favour protein and fibre, which most people under-eat.
    """
    pool = filter_foods(foods, diet, allergies).copy()
    pool = pool[pool["category"] != "Fats"]
    if pool.empty:
        return pool
    weights = {"protein": 1.6, "fibre": 1.4, "carbs": 0.6, "fat": 0.4}
    kcal_left = max(remaining.get("kcal", 0), 0)
    scores = []
    for _, f in pool.iterrows():
        s_factor = f["serving_g"] / 100
        serving = {n: f[n] * s_factor for n in NUTRIENTS}
        score = 0.0
        for n, w in weights.items():
            t = targets.get(n) or 1
            score += w * min(serving[n], max(remaining.get(n, 0), 0)) / t
        # nutrient density per 100 kcal (protein + fibre)
        density = (serving["protein"] + serving["fibre"]) / max(serving["kcal"], 1) * 100
        score += 0.02 * density
        if serving["kcal"] > kcal_left:
            score -= (serving["kcal"] - kcal_left) / max(targets.get("kcal", 2000), 1) * 3
        if prefer_low_gi and f["gi"] >= 70:
            score -= 0.3
        if f["category"] in {"Snacks", "Beverages"} and f["food"] not in {"Buttermilk", "Coconut water"}:
            score -= 0.15
        scores.append(score)
    pool["score"] = scores
    pool["serving_kcal"] = (pool["kcal"] * pool["serving_g"] / 100).round(0)
    pool["serving_protein"] = (pool["protein"] * pool["serving_g"] / 100).round(1)
    pool["serving_fibre"] = (pool["fibre"] * pool["serving_g"] / 100).round(1)
    pool["serving_carbs"] = (pool["carbs"] * pool["serving_g"] / 100).round(1)
    pool["why"] = pool.apply(lambda r: _reason(r, remaining, targets), axis=1)
    return pool.sort_values("score", ascending=False).head(top_n).reset_index(drop=True)


def _reason(r: pd.Series, remaining: dict, targets: dict) -> str:
    parts = []
    if remaining.get("protein", 0) > 0.15 * (targets.get("protein") or 1) and r["serving_protein"] >= 6:
        parts.append(f"{r['serving_protein']:g} g protein")
    if remaining.get("fibre", 0) > 0.15 * (targets.get("fibre") or 1) and r["serving_fibre"] >= 2.5:
        parts.append(f"{r['serving_fibre']:g} g fibre")
    if r["gi"] < 40 and r["serving_carbs"] > 5:
        parts.append("low GI")
    if not parts:
        parts.append(f"light option ({int(r['serving_kcal'])} kcal)")
    return ", ".join(parts)


def daily_insights(gap: pd.DataFrame, water_ml: float, water_target: float, meals: pd.DataFrame) -> list[str]:
    tips = []
    g = gap.set_index("key")
    if meals.empty:
        return ["No meals logged yet today. Add your first meal in Food & Meal Tracking."]
    if g.loc["protein", "% of target"] is not None and g.loc["protein", "% of target"] < 70:
        tips.append(f"Protein is at {g.loc['protein', '% of target']:.0f}% of your estimated target. Pulses, paneer, tofu, eggs or curd can help close the gap.")
    if g.loc["fibre", "% of target"] is not None and g.loc["fibre", "% of target"] < 70:
        tips.append(f"Fibre is at {g.loc['fibre', '% of target']:.0f}% of target. Whole grains, vegetables, fruit with skin and seeds add fibre.")
    if g.loc["kcal", "% of target"] is not None and g.loc["kcal", "% of target"] > 110:
        tips.append("Calories are above today's estimated target.")
    if g.loc["fat", "% of target"] is not None and g.loc["fat", "% of target"] > 120:
        tips.append("Fat intake is well above target; fried foods and added oils/ghee are the usual contributors.")
    high_gi = meals[meals["gi"] >= 70]
    if not high_gi.empty:
        tips.append("High-GI items logged today: " + ", ".join(sorted(set(high_gi["food"]))) + ". Pairing them with protein or fibre can soften glucose spikes.")
    if water_ml < 0.6 * water_target:
        tips.append(f"Water: {water_ml:.0f} ml of an estimated {water_target:.0f} ml.")
    if not tips:
        tips.append("Intake looks balanced against your estimated targets so far today.")
    return tips
