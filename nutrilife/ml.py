"""Experimental glucose-response prediction with scikit-learn.

Features describe a meal and the state before it; target is the post-meal (~2 h) glucose reading.
When the user has fewer than MIN_USER_ROWS paired readings, a synthetic demo dataset is used so the
workflow (preprocessing -> training -> evaluation -> prediction) can still be explored.
Predictions are experimental estimates, not medical forecasts.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

FEATURES = ["carbs", "fibre", "protein", "fat", "glycemic_load", "baseline_glucose", "hour", "activity_minutes"]
TARGET = "post_meal_glucose"
MIN_USER_ROWS = 15

MODELS = {
    "Linear Regression": lambda: make_pipeline(StandardScaler(), LinearRegression()),
    "Random Forest Regression": lambda: RandomForestRegressor(n_estimators=200, max_depth=6, random_state=42),
    "Gradient Boosting": lambda: GradientBoostingRegressor(n_estimators=200, max_depth=3, learning_rate=0.05, random_state=42),
}


def synthetic_dataset(n: int = 400, seed: int = 7) -> pd.DataFrame:
    """Physiologically-flavoured toy data for demonstration only."""
    rng = np.random.default_rng(seed)
    carbs = rng.uniform(5, 120, n)
    fibre = rng.uniform(0, 15, n)
    protein = rng.uniform(2, 45, n)
    fat = rng.uniform(1, 40, n)
    gi = rng.uniform(25, 85, n)
    gl = gi * carbs / 100
    base = rng.normal(92, 9, n)
    hour = rng.integers(6, 23, n)
    act = rng.choice([0, 0, 0, 10, 20, 30, 45], n)
    rise = 0.9 * gl + 0.18 * carbs - 1.4 * fibre - 0.25 * protein - 0.15 * fat - 0.35 * act + 0.6 * np.maximum(hour - 18, 0)
    post = base + np.clip(rise, -10, None) + rng.normal(0, 8, n)
    return pd.DataFrame(
        {"carbs": carbs, "fibre": fibre, "protein": protein, "fat": fat, "glycemic_load": gl,
         "baseline_glucose": base, "hour": hour, "activity_minutes": act, TARGET: post}
    ).round(1)


def preprocess(df: pd.DataFrame) -> pd.DataFrame:
    """Drop duplicates, coerce numerics, drop rows missing the target, impute feature gaps with medians."""
    out = df.drop_duplicates().copy()
    for c in FEATURES + [TARGET]:
        if c not in out:
            out[c] = np.nan
        out[c] = pd.to_numeric(out[c], errors="coerce")
    out = out.dropna(subset=[TARGET])
    out = out[(out[TARGET] > 30) & (out[TARGET] < 500)]
    out[FEATURES] = out[FEATURES].fillna(out[FEATURES].median()).fillna(0)
    return out[FEATURES + [TARGET]].reset_index(drop=True)


def build_user_dataset(meals: pd.DataFrame, glucose: pd.DataFrame, activity: pd.DataFrame | None = None) -> pd.DataFrame:
    """Pair each post-meal reading with the meal logged 1-3 h before it and the closest earlier fasting/pre-meal reading."""
    if meals.empty or glucose.empty:
        return pd.DataFrame(columns=FEATURES + [TARGET])
    m = meals.copy()
    m["dt"] = pd.to_datetime(m["day"] + " " + m["time"], errors="coerce")
    m["gl"] = m["gi"].fillna(50) * m["carbs"] / 100
    g = glucose.copy()
    rows = []
    post = g[g["context"].str.contains("after", case=False, na=False)]
    pre = g[~g["context"].str.contains("after", case=False, na=False)]
    for _, r in post.iterrows():
        window = m[(m["dt"] <= r["ts"] - pd.Timedelta(minutes=45)) & (m["dt"] >= r["ts"] - pd.Timedelta(hours=3))]
        if window.empty:
            continue
        before = pre[(pre["ts"] < r["ts"]) & (pre["ts"] >= r["ts"] - pd.Timedelta(hours=12))]
        base = before.iloc[-1]["value"] if not before.empty else np.nan
        act = 0.0
        if activity is not None and not activity.empty:
            act = float(activity[activity["day"] == str(r["ts"].date())]["minutes"].sum())
        rows.append(
            {"carbs": window["carbs"].sum(), "fibre": window["fibre"].sum(), "protein": window["protein"].sum(),
             "fat": window["fat"].sum(), "glycemic_load": window["gl"].sum(), "baseline_glucose": base,
             "hour": window["dt"].iloc[0].hour, "activity_minutes": act, TARGET: r["value"]}
        )
    return pd.DataFrame(rows, columns=FEATURES + [TARGET])


def evaluate_models(df: pd.DataFrame, test_size: float = 0.25, seed: int = 42) -> tuple[pd.DataFrame, dict]:
    data = preprocess(df)
    X, y = data[FEATURES], data[TARGET]
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=test_size, random_state=seed)
    results, fitted = [], {}
    for name, factory in MODELS.items():
        model = factory().fit(X_tr, y_tr)
        pred = model.predict(X_te)
        mse = mean_squared_error(y_te, pred)
        results.append(
            {"Model": name, "MAE": mean_absolute_error(y_te, pred), "MSE": mse, "RMSE": float(np.sqrt(mse)),
             "R²": r2_score(y_te, pred)}
        )
        fitted[name] = {"model": model, "y_test": y_te.to_numpy(), "pred": pred}
    res = pd.DataFrame(results).round(3).sort_values("RMSE").reset_index(drop=True)
    return res, fitted


def feature_importance(model) -> pd.DataFrame | None:
    est = model
    if hasattr(model, "steps"):
        est = model.steps[-1][1]
        if hasattr(est, "coef_"):
            return pd.DataFrame({"Feature": FEATURES, "Importance": np.abs(est.coef_)}).sort_values("Importance")
    if hasattr(est, "feature_importances_"):
        return pd.DataFrame({"Feature": FEATURES, "Importance": est.feature_importances_}).sort_values("Importance")
    return None


def predict_one(model, **kw) -> float:
    x = pd.DataFrame([{f: float(kw.get(f, 0)) for f in FEATURES}])
    return float(model.predict(x)[0])
