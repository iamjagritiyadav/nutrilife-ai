"""SQLite storage for profile, meals, glucose, lifestyle and lab records."""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path

import pandas as pd

DEFAULT_DB = Path(os.environ.get("NUTRILIFE_DB", Path(__file__).resolve().parent.parent / "data" / "nutrilife.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    time TEXT NOT NULL,
    meal_type TEXT NOT NULL,
    food TEXT NOT NULL,
    grams REAL NOT NULL,
    kcal REAL, protein REAL, carbs REAL, fat REAL, fibre REAL,
    gi REAL
);
CREATE TABLE IF NOT EXISTS glucose (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    value REAL NOT NULL,
    context TEXT,
    carbs_before REAL,
    gl_before REAL,
    note TEXT
);
CREATE TABLE IF NOT EXISTS water (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    ml REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    activity TEXT NOT NULL,
    minutes REAL NOT NULL,
    kcal REAL
);
CREATE TABLE IF NOT EXISTS sleep (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL UNIQUE,
    hours REAL NOT NULL,
    quality TEXT
);
CREATE TABLE IF NOT EXISTS weight (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL UNIQUE,
    kg REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS lab_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_date TEXT NOT NULL,
    source TEXT,
    test TEXT NOT NULL,
    value REAL,
    unit TEXT,
    ref_low REAL,
    ref_high REAL
);
"""


class Database:
    def __init__(self, path: Path | str = DEFAULT_DB):
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._mem = sqlite3.connect(":memory:", check_same_thread=False) if self.path == ":memory:" else None
        with self.conn() as c:
            c.executescript(SCHEMA)

    @contextmanager
    def conn(self):
        if self._mem is not None:
            yield self._mem
            self._mem.commit()
            return
        c = sqlite3.connect(self.path)
        try:
            yield c
            c.commit()
        finally:
            c.close()

    def _df(self, sql: str, params: tuple = ()) -> pd.DataFrame:
        with self.conn() as c:
            return pd.read_sql_query(sql, c, params=params)

    def _exec(self, sql: str, params: tuple = ()) -> None:
        with self.conn() as c:
            c.execute(sql, params)

    # ---------------- profile
    def save_profile(self, data: dict) -> None:
        self._exec(
            "INSERT INTO profile (id, data, updated_at) VALUES (1, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at",
            (json.dumps(data), datetime.now().isoformat(timespec="seconds")),
        )

    def get_profile(self) -> dict | None:
        with self.conn() as c:
            row = c.execute("SELECT data FROM profile WHERE id = 1").fetchone()
        return json.loads(row[0]) if row else None

    # ---------------- meals
    def add_meal(self, day: date, time: str, meal_type: str, food: str, grams: float, n: dict, gi: float) -> None:
        self._exec(
            "INSERT INTO meals (day, time, meal_type, food, grams, kcal, protein, carbs, fat, fibre, gi) "
            "VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (str(day), time, meal_type, food, grams, n["kcal"], n["protein"], n["carbs"], n["fat"], n["fibre"], gi),
        )

    def meals_on(self, day: date) -> pd.DataFrame:
        return self._df("SELECT * FROM meals WHERE day = ? ORDER BY time", (str(day),))

    def meals_between(self, start: date, end: date) -> pd.DataFrame:
        return self._df("SELECT * FROM meals WHERE day BETWEEN ? AND ? ORDER BY day, time", (str(start), str(end)))

    def all_meals(self) -> pd.DataFrame:
        return self._df("SELECT * FROM meals ORDER BY day, time")

    def delete_meal(self, meal_id: int) -> None:
        self._exec("DELETE FROM meals WHERE id = ?", (int(meal_id),))

    # ---------------- glucose
    def add_glucose(self, ts: datetime, value: float, context: str, carbs_before: float, gl_before: float, note: str = "") -> None:
        self._exec(
            "INSERT INTO glucose (ts, value, context, carbs_before, gl_before, note) VALUES (?,?,?,?,?,?)",
            (ts.isoformat(timespec="minutes"), value, context, carbs_before, gl_before, note),
        )

    def glucose(self) -> pd.DataFrame:
        df = self._df("SELECT * FROM glucose ORDER BY ts")
        if not df.empty:
            df["ts"] = pd.to_datetime(df["ts"])
        return df

    def delete_glucose(self, gid: int) -> None:
        self._exec("DELETE FROM glucose WHERE id = ?", (int(gid),))

    # ---------------- lifestyle
    def add_water(self, day: date, ml: float) -> None:
        self._exec("INSERT INTO water (day, ml) VALUES (?, ?)", (str(day), ml))

    def water_by_day(self) -> pd.DataFrame:
        return self._df("SELECT day, SUM(ml) AS ml FROM water GROUP BY day ORDER BY day")

    def water_on(self, day: date) -> float:
        with self.conn() as c:
            v = c.execute("SELECT COALESCE(SUM(ml),0) FROM water WHERE day = ?", (str(day),)).fetchone()[0]
        return float(v)

    def add_activity(self, day: date, activity: str, minutes: float, kcal: float) -> None:
        self._exec("INSERT INTO activity (day, activity, minutes, kcal) VALUES (?,?,?,?)", (str(day), activity, minutes, kcal))

    def activities(self) -> pd.DataFrame:
        return self._df("SELECT * FROM activity ORDER BY day")

    def set_sleep(self, day: date, hours: float, quality: str) -> None:
        self._exec(
            "INSERT INTO sleep (day, hours, quality) VALUES (?,?,?) "
            "ON CONFLICT(day) DO UPDATE SET hours=excluded.hours, quality=excluded.quality",
            (str(day), hours, quality),
        )

    def sleep(self) -> pd.DataFrame:
        return self._df("SELECT * FROM sleep ORDER BY day")

    def set_weight(self, day: date, kg: float) -> None:
        self._exec(
            "INSERT INTO weight (day, kg) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET kg=excluded.kg",
            (str(day), kg),
        )

    def weights(self) -> pd.DataFrame:
        return self._df("SELECT * FROM weight ORDER BY day")

    # ---------------- labs
    def add_lab_results(self, report_date: date, source: str, rows: pd.DataFrame) -> int:
        n = 0
        with self.conn() as c:
            for _, r in rows.iterrows():
                c.execute(
                    "INSERT INTO lab_results (report_date, source, test, value, unit, ref_low, ref_high) VALUES (?,?,?,?,?,?,?)",
                    (
                        str(report_date),
                        source,
                        str(r["Test"]),
                        _num(r.get("Value")),
                        str(r.get("Unit") or ""),
                        _num(r.get("Ref low")),
                        _num(r.get("Ref high")),
                    ),
                )
                n += 1
        return n

    def lab_results(self) -> pd.DataFrame:
        return self._df("SELECT * FROM lab_results ORDER BY report_date DESC, test")

    def delete_lab_report(self, report_date: str, source: str) -> None:
        self._exec("DELETE FROM lab_results WHERE report_date = ? AND source = ?", (report_date, source))

    # ---------------- maintenance
    def export_json(self) -> str:
        out = {"profile": self.get_profile()}
        for t in ["meals", "glucose", "water", "activity", "sleep", "weight", "lab_results"]:
            out[t] = self._df(f"SELECT * FROM {t}").to_dict(orient="records")
        return json.dumps(out, indent=2, default=str)

    def clear_all(self) -> None:
        with self.conn() as c:
            for t in ["profile", "meals", "glucose", "water", "activity", "sleep", "weight", "lab_results"]:
                c.execute(f"DELETE FROM {t}")


def _num(v):
    try:
        if v is None or v == "" or pd.isna(v):
            return None
        return float(v)
    except (TypeError, ValueError):
        return None
