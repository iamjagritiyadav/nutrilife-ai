"""Unit tests: calculation verification, input validation, parsing, storage, ML and recommendations."""

import sys
from datetime import date, datetime
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from nutrilife import ml, ocr  # noqa: E402
from nutrilife.db import Database  # noqa: E402
from nutrilife.nutrition import (  # noqa: E402
    Profile, bmi, bmi_category, bmr_mifflin, daily_targets, filter_foods, gap_analysis, glycemic_load, load_foods,
    nutrients_for, totals,
)
from nutrilife.recommend import recommend  # noqa: E402

FOODS = load_foods()


def profile(**kw):
    base = dict(name="T", age=30, sex="Male", height_cm=175, weight_kg=70,
                activity="Moderately active (3-5 days/week)", goal="Maintain weight", diet="Vegetarian")
    base.update(kw)
    return Profile(**base)


# ---------------------------------------------------------------- calculations
def test_bmi_and_category():
    assert bmi(70, 175) == 22.9
    assert bmi_category(22.9) == "Healthy range"
    assert bmi_category(24.0) == "Overweight"
    assert bmi_category(24.0, asian_cutoffs=False) == "Healthy range"
    assert bmi_category(17.0) == "Underweight"


def test_bmi_rejects_invalid_input():
    with pytest.raises(ValueError):
        bmi(70, 0)


def test_bmr_mifflin_matches_formula():
    assert bmr_mifflin(70, 175, 30, "Male") == pytest.approx(10 * 70 + 6.25 * 175 - 150 + 5)
    assert bmr_mifflin(60, 160, 30, "Female") == pytest.approx(10 * 60 + 6.25 * 160 - 150 - 161)


def test_targets_energy_balance():
    t = daily_targets(profile())
    energy_from_macros = t["protein"] * 4 + t["carbs"] * 4 + t["fat"] * 9
    assert energy_from_macros == pytest.approx(t["kcal"], rel=0.02)
    assert t["protein"] == 70  # 1.0 g/kg
    assert daily_targets(profile(goal="Lose weight (gradual)"))["kcal"] < t["kcal"]


def test_targets_respect_minimum_energy():
    t = daily_targets(profile(sex="Female", weight_kg=40, height_cm=145, age=70, activity="Sedentary (little or no exercise)",
                              goal="Lose weight (gradual)"))
    assert t["kcal"] >= 1200


def test_nutrients_scale_with_quantity():
    rice = FOODS.set_index("food").loc["Basmati rice (cooked)"]
    n = nutrients_for(rice, 200)
    assert n["kcal"] == pytest.approx(260)
    assert n["carbs"] == pytest.approx(56.4)
    with pytest.raises(ValueError):
        nutrients_for(rice, -5)


def test_totals_and_gaps():
    meals = pd.DataFrame([{"kcal": 500, "protein": 20, "carbs": 60, "fat": 15, "fibre": 5},
                          {"kcal": 300, "protein": 10, "carbs": 40, "fat": 10, "fibre": 3}])
    tot = totals(meals)
    assert tot == {"kcal": 800, "protein": 30, "carbs": 100, "fat": 25, "fibre": 8}
    gap = gap_analysis(tot, {"kcal": 2000, "protein": 60, "carbs": 250, "fat": 60, "fibre": 30}).set_index("key")
    assert gap.loc["protein", "Remaining"] == 30
    assert gap.loc["protein", "Status"] == "Below target"
    assert totals(pd.DataFrame())["kcal"] == 0


def test_glycemic_load():
    assert glycemic_load(50, 40) == 20.0


def test_food_database_is_consistent():
    assert FOODS["food"].is_unique
    assert (FOODS[["kcal", "protein", "carbs", "fat", "fibre"]] >= 0).all().all()
    # Atwater check: macro energy within 25% of stated kcal for foods with meaningful energy
    est = FOODS["protein"] * 4 + FOODS["carbs"] * 4 + FOODS["fat"] * 9
    sub = FOODS[FOODS["kcal"] > 20]
    assert ((est[sub.index] - sub["kcal"]).abs() / sub["kcal"] < 0.25).mean() > 0.9


def test_diet_and_allergy_filter():
    vegan = filter_foods(FOODS, "Vegan", [])
    assert set(vegan["diet"]) == {"vegan"}
    no_dairy = filter_foods(FOODS, "Vegetarian", ["dairy"])
    assert not no_dairy["allergens"].str.contains("dairy").any()
    assert "Chicken breast (cooked)" not in set(filter_foods(FOODS, "Eggetarian", [])["food"])


# ---------------------------------------------------------------- OCR parsing
def test_parse_sample_report():
    df = ocr.parse_lab_text(ocr.SAMPLE_REPORT).set_index("Test")
    assert len(df) == 10
    assert df.loc["Fasting Blood Glucose", "Value"] == 108
    assert (df.loc["Fasting Blood Glucose", "Ref low"], df.loc["Fasting Blood Glucose", "Ref high"]) == (70, 100)
    assert df.loc["Vitamin D (25-OH)", "Value"] == 18.2
    assert df.loc["HDL Cholesterol", "Ref low"] == 40
    assert df.loc["Hemoglobin", "Unit"] == "g/dL"


def test_parse_uses_typical_range_when_missing():
    df = ocr.parse_lab_text("Serum Creatinine : 1.0 mg/dl")
    assert df.iloc[0]["Range source"] == "typical"


def test_flags():
    assert ocr.flag(108, 70, 100) == "Above range"
    assert ocr.flag(11.4, 12, 15.5) == "Below range"
    assert ocr.flag(44, 40, None) == "Within range"
    assert ocr.flag("abc", 1, 2) == "-"


# ---------------------------------------------------------------- storage
def test_database_roundtrip():
    db = Database(":memory:")
    db.save_profile({"name": "A", "age": 20})
    assert db.get_profile()["name"] == "A"
    rice = FOODS.set_index("food").loc["Basmati rice (cooked)"]
    db.add_meal(date(2026, 1, 1), "13:00", "Lunch", "Basmati rice (cooked)", 150, nutrients_for(rice, 150), 58)
    assert len(db.meals_on(date(2026, 1, 1))) == 1
    db.add_glucose(datetime(2026, 1, 1, 15, 0), 140, "2 h after meal", 42, 24)
    assert db.glucose().iloc[0]["value"] == 140
    db.add_water(date(2026, 1, 1), 250)
    db.add_water(date(2026, 1, 1), 500)
    assert db.water_on(date(2026, 1, 1)) == 750
    db.set_weight(date(2026, 1, 1), 70)
    db.set_weight(date(2026, 1, 1), 69.5)  # upsert
    assert db.weights()["kg"].tolist() == [69.5]
    db.clear_all()
    assert db.get_profile() is None


# ---------------------------------------------------------------- ML
def test_models_learn_synthetic_relationship():
    res, fitted = ml.evaluate_models(ml.synthetic_dataset(300))
    assert set(res["Model"]) == set(ml.MODELS)
    assert res["R²"].max() > 0.6
    m = fitted[res.iloc[0]["Model"]]["model"]
    low = ml.predict_one(m, carbs=20, fibre=8, protein=20, fat=10, glycemic_load=8, baseline_glucose=90, hour=13)
    high = ml.predict_one(m, carbs=110, fibre=1, protein=5, fat=5, glycemic_load=85, baseline_glucose=90, hour=13)
    assert high > low


def test_preprocess_handles_bad_rows():
    df = ml.synthetic_dataset(20)
    df.loc[0, "carbs"] = None
    df.loc[1, ml.TARGET] = None
    df = pd.concat([df, df.iloc[[2]]])
    clean = ml.preprocess(df)
    assert clean[ml.FEATURES].notna().all().all()
    assert len(clean) == 19


# ---------------------------------------------------------------- recommendations
def test_recommendations_respect_filters_and_gaps():
    t = {"kcal": 2000, "protein": 70, "carbs": 250, "fat": 60, "fibre": 28}
    remaining = {"kcal": 600, "protein": 35, "carbs": 50, "fat": 10, "fibre": 15}
    rec = recommend(FOODS, remaining, t, "Vegan", ["peanuts"], top_n=5)
    assert len(rec) == 5
    assert set(rec["diet"]) == {"vegan"}
    assert not rec["allergens"].str.contains("peanuts").any()
    assert rec["serving_protein"].mean() > 5
