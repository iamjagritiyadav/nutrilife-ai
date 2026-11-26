"""Nutritional calculations: energy requirements, macro targets, food lookups and daily totals."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
FOODS_CSV = DATA_DIR / "foods.csv"

NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fibre"]
NUTRIENT_LABELS = {
    "kcal": "Calories (kcal)",
    "protein": "Protein (g)",
    "carbs": "Carbohydrates (g)",
    "fat": "Fats (g)",
    "fibre": "Dietary Fibre (g)",
}

# Physical activity level multipliers (FAO/WHO style)
ACTIVITY_LEVELS = {
    "Sedentary (little or no exercise)": 1.2,
    "Lightly active (1-3 days/week)": 1.375,
    "Moderately active (3-5 days/week)": 1.55,
    "Very active (6-7 days/week)": 1.725,
    "Extra active (physical job + training)": 1.9,
}

GOALS = {
    "Maintain weight": 0,
    "Lose weight (gradual)": -400,
    "Gain weight / muscle (gradual)": 300,
}

DIET_TYPES = ["Vegetarian", "Vegan", "Eggetarian", "Non-vegetarian"]
# which food 'diet' tags each diet type may eat
DIET_ALLOWED = {
    "Vegan": {"vegan"},
    "Vegetarian": {"vegan", "veg"},
    "Eggetarian": {"vegan", "veg", "egg"},
    "Non-vegetarian": {"vegan", "veg", "egg", "nonveg"},
}
ALLERGENS = ["dairy", "gluten", "egg", "soy", "peanuts", "tree nuts", "fish"]


@dataclass
class Profile:
    name: str
    age: int
    sex: str  # "Male" / "Female"
    height_cm: float
    weight_kg: float
    activity: str
    goal: str
    diet: str = "Vegetarian"
    allergies: tuple[str, ...] = ()
    health_conditions: str = ""


# ---------------------------------------------------------------- body metrics
def bmi(weight_kg: float, height_cm: float) -> float:
    if height_cm <= 0 or weight_kg <= 0:
        raise ValueError("Height and weight must be positive.")
    h = height_cm / 100
    return round(weight_kg / (h * h), 1)


def bmi_category(value: float, asian_cutoffs: bool = True) -> str:
    """WHO categories; Asian cut-offs (23/27.5) are commonly used for Indian adults."""
    over, obese = (23.0, 27.5) if asian_cutoffs else (25.0, 30.0)
    if value < 18.5:
        return "Underweight"
    if value < over:
        return "Healthy range"
    if value < obese:
        return "Overweight"
    return "Obese"


def bmr_mifflin(weight_kg: float, height_cm: float, age: int, sex: str) -> float:
    """Mifflin-St Jeor basal metabolic rate (kcal/day)."""
    base = 10 * weight_kg + 6.25 * height_cm - 5 * age
    return base + 5 if sex.lower().startswith("m") else base - 161


def tdee(bmr_value: float, activity: str) -> float:
    return bmr_value * ACTIVITY_LEVELS[activity]


def daily_targets(p: Profile) -> dict[str, float]:
    """Estimated daily targets for calories and macronutrients."""
    b = bmr_mifflin(p.weight_kg, p.height_cm, p.age, p.sex)
    energy = tdee(b, p.activity) + GOALS[p.goal]
    floor = 1500 if p.sex.lower().startswith("m") else 1200
    energy = max(energy, floor)

    # Protein: 1.0 g/kg baseline, 1.2 g/kg if losing, 1.4 g/kg if gaining/very active
    factor = 1.0
    if "Lose" in p.goal:
        factor = 1.2
    if "Gain" in p.goal or ACTIVITY_LEVELS[p.activity] >= 1.725:
        factor = 1.4
    protein = p.weight_kg * factor
    fat = energy * 0.27 / 9
    carbs = max(energy - protein * 4 - fat * 9, 0) / 4
    fibre = energy / 1000 * 14  # 14 g per 1000 kcal
    return {
        "kcal": round(energy),
        "protein": round(protein),
        "carbs": round(carbs),
        "fat": round(fat),
        "fibre": round(fibre),
        "bmr": round(b),
        "water_ml": round(p.weight_kg * 35 / 250) * 250,
    }


# ---------------------------------------------------------------- foods
def load_foods(path: Path | str = FOODS_CSV) -> pd.DataFrame:
    df = pd.read_csv(path)
    df["allergens"] = df["allergens"].fillna("")
    df = df.drop_duplicates(subset="food").reset_index(drop=True)
    return df


def nutrients_for(food_row: pd.Series | dict, grams: float) -> dict[str, float]:
    """Scale per-100 g values to the quantity eaten."""
    if grams < 0:
        raise ValueError("Quantity cannot be negative.")
    factor = grams / 100.0
    return {n: round(float(food_row[n]) * factor, 1) for n in NUTRIENTS}


def totals(meals: pd.DataFrame) -> dict[str, float]:
    if meals is None or meals.empty:
        return {n: 0.0 for n in NUTRIENTS}
    return {n: round(float(meals[n].sum()), 1) for n in NUTRIENTS}


def gap_analysis(intake: dict[str, float], targets: dict[str, float]) -> pd.DataFrame:
    rows = []
    for n in NUTRIENTS:
        t = targets.get(n, 0) or 0
        v = intake.get(n, 0)
        pct = (v / t * 100) if t else np.nan
        if np.isnan(pct):
            status = "-"
        elif pct < 70:
            status = "Below target"
        elif pct <= 110:
            status = "On track"
        else:
            status = "Above target"
        rows.append(
            {
                "Nutrient": NUTRIENT_LABELS[n],
                "key": n,
                "Consumed": round(v, 1),
                "Target": t,
                "Remaining": round(max(t - v, 0), 1),
                "% of target": round(pct, 0) if not np.isnan(pct) else None,
                "Status": status,
            }
        )
    return pd.DataFrame(rows)


def filter_foods(foods: pd.DataFrame, diet: str, allergies: list[str] | tuple[str, ...]) -> pd.DataFrame:
    allowed = DIET_ALLOWED.get(diet, DIET_ALLOWED["Non-vegetarian"])
    out = foods[foods["diet"].isin(allowed)]
    for a in allergies:
        out = out[~out["allergens"].str.contains(a, case=False, regex=False)]
    return out


def glycemic_load(gi: float, carbs_g: float) -> float:
    return round(gi * carbs_g / 100, 1)
