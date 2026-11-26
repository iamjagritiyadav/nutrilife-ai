"""Generate two weeks of realistic sample data so every screen can be explored immediately."""

from __future__ import annotations

from datetime import date, datetime, timedelta

import numpy as np
import pandas as pd

from .db import Database
from .nutrition import glycemic_load, nutrients_for

DEMO_PROFILE = {
    "name": "Demo User", "age": 32, "sex": "Female", "height_cm": 162.0, "weight_kg": 66.0,
    "activity": "Lightly active (1-3 days/week)", "goal": "Lose weight (gradual)", "diet": "Eggetarian",
    "allergies": [], "health_conditions": "",
}

MENU = {
    "Breakfast": [[("Poha (cooked)", 180), ("Masala chai (with sugar)", 150)],
                  [("Idli", 120), ("Moong dal (cooked)", 100)],
                  [("Oats (dry)", 40), ("Milk (toned)", 200), ("Banana", 120)],
                  [("Egg (boiled)", 100), ("Whole wheat bread", 60)],
                  [("Paratha (plain)", 80), ("Curd / yogurt (whole milk)", 150)]],
    "Lunch": [[("Basmati rice (cooked)", 200), ("Toor dal (cooked)", 150), ("Mixed vegetable sabzi", 120)],
              [("Chapati / roti (whole wheat)", 80), ("Rajma / kidney beans (cooked)", 150), ("Green salad", 100)],
              [("Brown rice (cooked)", 150), ("Chana / chickpeas (cooked)", 150), ("Cucumber", 100)],
              [("Chapati / roti (whole wheat)", 120), ("Palak paneer", 180)]],
    "Snack": [[("Apple", 180)], [("Almonds", 28)], [("Samosa", 60), ("Masala chai (with sugar)", 150)],
              [("Sprouts (moong)", 100)], [("Biscuits (marie)", 28), ("Masala chai (with sugar)", 150)]],
    "Dinner": [[("Chapati / roti (whole wheat)", 80), ("Moong dal (cooked)", 150), ("Mixed vegetable sabzi", 150)],
               [("Basmati rice (cooked)", 180), ("Palak paneer", 150)],
               [("Dosa (plain)", 180), ("Green salad", 100)],
               [("Quinoa (cooked)", 150), ("Tofu (firm)", 100), ("Broccoli", 100)]],
}
TIMES = {"Breakfast": "08:30", "Lunch": "13:30", "Snack": "17:00", "Dinner": "20:30"}


def load_demo(db: Database, foods: pd.DataFrame, days: int = 14, seed: int = 3) -> None:
    rng = np.random.default_rng(seed)
    db.clear_all()
    db.save_profile(DEMO_PROFILE)
    idx = foods.set_index("food")
    today = date.today()
    weight = 67.2
    for i in range(days, -1, -1):
        d = today - timedelta(days=i)
        day_meals = {}
        for mt, options in MENU.items():
            if mt == "Snack" and rng.random() < 0.25:
                continue
            if i == 0 and mt == "Dinner":
                continue  # leave room to log today's dinner
            combo = options[rng.integers(len(options))]
            day_meals[mt] = combo
            for food, g in combo:
                g = round(g * rng.uniform(0.85, 1.2))
                row = idx.loc[food]
                db.add_meal(d, TIMES[mt], mt, food, g, nutrients_for(row, g), float(row["gi"]))
        # glucose: fasting + 2h after lunch
        fasting = rng.normal(98, 6)
        db.add_glucose(datetime.combine(d, datetime.min.time()).replace(hour=7, minute=30), round(fasting), "Fasting", 0, 0)
        lunch = day_meals.get("Lunch", [])
        carbs = sum(idx.loc[f, "carbs"] * g / 100 for f, g in lunch)
        gl = sum(glycemic_load(idx.loc[f, "gi"], idx.loc[f, "carbs"] * g / 100) for f, g in lunch)
        fibre = sum(idx.loc[f, "fibre"] * g / 100 for f, g in lunch)
        post = fasting + 0.9 * gl + 0.15 * carbs - 1.2 * fibre + rng.normal(0, 7)
        db.add_glucose(datetime.combine(d, datetime.min.time()).replace(hour=15, minute=30), round(post), "2 h after meal", round(carbs, 1), round(gl, 1))
        # lifestyle
        for _ in range(int(rng.integers(4, 10))):
            db.add_water(d, 250)
        if rng.random() < 0.6:
            mins = int(rng.choice([20, 30, 45]))
            db.add_activity(d, "Brisk walking", mins, round(4.3 * weight * mins / 60))
        if rng.random() < 0.2:
            db.add_activity(d, "Yoga", 30, round(2.5 * weight * 0.5))
        db.set_sleep(d, round(float(rng.normal(6.9, 0.7)), 1), str(rng.choice(["Good", "Fair", "Good", "Poor"])))
        weight -= rng.uniform(0.0, 0.12)
        if i % 2 == 0:
            db.set_weight(d, round(weight + rng.normal(0, 0.15), 1))
