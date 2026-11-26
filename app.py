"""NUTRILIFE AI - Streamlit web application.

Run with:  streamlit run app.py
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from nutrilife import ml, ocr
from nutrilife.db import Database
from nutrilife.demo import load_demo
from nutrilife.nutrition import (
    ACTIVITY_LEVELS, ALLERGENS, DIET_TYPES, GOALS, NUTRIENT_LABELS, NUTRIENTS, Profile, bmi, bmi_category,
    daily_targets, filter_foods, gap_analysis, glycemic_load, load_foods, nutrients_for, totals,
)
from nutrilife.recommend import daily_insights, recommend

st.set_page_config(page_title="NUTRILIFE AI", page_icon="🥗", layout="wide", initial_sidebar_state="expanded")

GREEN, TEAL, AMBER, CORAL, SLATE = "#2E7D5B", "#3A8FB7", "#E0A030", "#D9604C", "#5B6770"
MACRO_COLORS = {"Protein": GREEN, "Carbohydrates": TEAL, "Fats": AMBER}
DISCLAIMER = ("NUTRILIFE AI is for nutritional awareness and information only. It does not provide medical "
              "diagnosis or treatment. Please consult a qualified healthcare professional for medical decisions.")

st.markdown(
    """
    <style>
      .block-container {padding-top: 3rem; padding-bottom: 2rem;}
      div[data-testid="stMetric"] {background: var(--secondary-background-color); border-radius: 12px; padding: 12px 16px;}
      .nl-title {font-size: 1.9rem; font-weight: 700; margin-bottom: 0;}
      .nl-sub {color: #6b7a80; margin-top: 0; margin-bottom: 1rem;}
      .nl-tip {border-left: 4px solid #2E7D5B; padding: 8px 12px; margin: 6px 0; background: rgba(46,125,91,0.06); border-radius: 4px;}
    </style>
    """,
    unsafe_allow_html=True,
)


# ======================================================================= state
@st.cache_resource
def get_db() -> Database:
    return Database()


@st.cache_data
def get_foods() -> pd.DataFrame:
    return load_foods()


db = get_db()
foods = get_foods()


def current_profile() -> Profile | None:
    p = db.get_profile()
    if not p:
        return None
    return Profile(
        name=p["name"], age=int(p["age"]), sex=p["sex"], height_cm=float(p["height_cm"]), weight_kg=float(p["weight_kg"]),
        activity=p["activity"], goal=p["goal"], diet=p.get("diet", "Vegetarian"), allergies=tuple(p.get("allergies", [])),
        health_conditions=p.get("health_conditions", ""),
    )


def header(title: str, sub: str) -> None:
    st.title(title)
    st.markdown(f"<p class='nl-sub'>{sub}</p>", unsafe_allow_html=True)


def need_profile() -> Profile | None:
    prof = current_profile()
    if prof is None:
        st.info("Create your profile first (or load sample data from **Data & Settings**) so targets can be estimated.")
        if st.button("Load sample data now", type="primary"):
            load_demo(db, foods)
            st.rerun()
    return prof


def progress_ring(value: float, target: float, label: str, color: str) -> go.Figure:
    pct = min(value / target, 1.0) if target else 0
    fig = go.Figure(go.Pie(values=[pct, 1 - pct], hole=0.75, marker_colors=[color, "rgba(128,128,128,0.15)"],
                           textinfo="none", sort=False, direction="clockwise", hoverinfo="skip"))
    fig.update_layout(showlegend=False, margin=dict(t=30, b=0, l=0, r=0), height=170,
                      title=dict(text=label, x=0.5, xanchor="center", font=dict(size=13)),
                      annotations=[dict(text=f"<b>{value:.0f}</b><br><span style='font-size:11px'>of {target:.0f}</span>",
                                        x=0.5, y=0.5, showarrow=False, font=dict(size=15))],
                      paper_bgcolor="rgba(0,0,0,0)")
    return fig


# ======================================================================= sidebar
PAGES = [
    "🏠 Dashboard", "👤 Profile & Targets", "🍽️ Food & Meal Tracking", "📊 Nutrition Analysis",
    "🥗 Food Recommendations", "🧾 Medical Reports (OCR)", "🩸 Glucose Monitoring", "🤖 ML Glucose Prediction",
    "🏃 Lifestyle Tracking", "⚙️ Data & Settings",
]
with st.sidebar:
    st.markdown("## 🥗 NUTRILIFE AI")
    st.caption("Personalized Nutrition & Metabolic Health Monitoring")
    page = st.radio("Navigate", PAGES, label_visibility="collapsed")
    st.divider()
    sel_day = st.date_input("Viewing day", value=date.today(), max_value=date.today())
    prof_s = current_profile()
    if prof_s:
        st.caption(f"Signed in as **{prof_s.name}** · {prof_s.diet}")
    st.divider()
    st.caption(DISCLAIMER)


# ======================================================================= pages
def page_dashboard():
    header("Dashboard", f"Your nutrition and health snapshot for {sel_day:%A, %d %B %Y}")
    prof = need_profile()
    if not prof:
        return
    t = daily_targets(prof)
    meals = db.meals_on(sel_day)
    intake = totals(meals)
    water = db.water_on(sel_day)

    cols = st.columns(5)
    for c, n, color in zip(cols, NUTRIENTS, [CORAL, GREEN, TEAL, AMBER, SLATE]):
        with c:
            st.plotly_chart(progress_ring(intake[n], t[n], NUTRIENT_LABELS[n], color), width="stretch",
                            config={"displayModeBar": False}, key=f"ring_{n}")

    b = bmi(prof.weight_kg, prof.height_cm)
    g = db.glucose()
    last_g = g.iloc[-1] if not g.empty else None
    sl = db.sleep()
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("BMI", f"{b}", bmi_category(b), delta_color="off", delta_arrow="off")
    m2.metric("Water today", f"{water/1000:.2f} L", f"target {t['water_ml']/1000:.2f} L", delta_color="off", delta_arrow="off")
    m3.metric("Last glucose", f"{last_g['value']:.0f} mg/dL" if last_g is not None else "—",
              f"{last_g['context']} · {last_g['ts']:%d %b %H:%M}" if last_g is not None else None, delta_color="off", delta_arrow="off")
    m4.metric("Sleep (last logged)", f"{sl.iloc[-1]['hours']:.1f} h" if not sl.empty else "—",
              sl.iloc[-1]["day"] if not sl.empty else None, delta_color="off", delta_arrow="off")

    left, right = st.columns([3, 2])
    with left:
        st.subheader("Insights for the day")
        gap = gap_analysis(intake, t)
        for tip in daily_insights(gap, water, t["water_ml"], meals):
            st.markdown(f"<div class='nl-tip'>{tip}</div>", unsafe_allow_html=True)
        st.subheader("Last 7 days · calories vs target")
        wk = db.meals_between(sel_day - timedelta(days=6), sel_day)
        days = pd.date_range(sel_day - timedelta(days=6), sel_day).strftime("%Y-%m-%d")
        daily = wk.groupby("day")["kcal"].sum().reindex(days, fill_value=0).reset_index()
        daily.columns = ["day", "kcal"]
        fig = px.bar(daily, x="day", y="kcal", color_discrete_sequence=[TEAL])
        fig.add_hline(y=t["kcal"], line_dash="dash", line_color=CORAL, annotation_text="target")
        fig.update_layout(height=280, margin=dict(t=10, b=10), xaxis_title=None, yaxis_title="kcal")
        st.plotly_chart(fig, width="stretch")
    with right:
        st.subheader("Today's meals")
        if meals.empty:
            st.caption("Nothing logged for this day yet.")
        else:
            by = meals.groupby("meal_type", sort=False)[["kcal", "protein", "carbs", "fat"]].sum().round(0)
            st.dataframe(by, width="stretch")
            macro = pd.DataFrame({"Macro": ["Protein", "Carbohydrates", "Fats"],
                                  "kcal": [intake["protein"] * 4, intake["carbs"] * 4, intake["fat"] * 9]})
            fig = px.pie(macro, names="Macro", values="kcal", hole=0.5, color="Macro", color_discrete_map=MACRO_COLORS)
            fig.update_layout(height=260, margin=dict(t=10, b=10), legend=dict(orientation="h"))
            st.plotly_chart(fig, width="stretch")


def page_profile():
    header("Profile & Targets", "Personal details used to estimate your daily energy and nutrient requirements")
    existing = db.get_profile() or {}
    with st.form("profile"):
        c1, c2, c3 = st.columns(3)
        name = c1.text_input("Name", existing.get("name", ""))
        age = c2.number_input("Age (years)", 10, 100, int(existing.get("age", 25)))
        sex = c3.selectbox("Sex", ["Male", "Female"], index=["Male", "Female"].index(existing.get("sex", "Male")))
        c4, c5, c6 = st.columns(3)
        height = c4.number_input("Height (cm)", 100.0, 230.0, float(existing.get("height_cm", 170.0)), step=0.5)
        weight = c5.number_input("Weight (kg)", 25.0, 250.0, float(existing.get("weight_kg", 65.0)), step=0.1)
        acts = list(ACTIVITY_LEVELS)
        activity = c6.selectbox("Physical activity", acts, index=acts.index(existing.get("activity", acts[1])))
        c7, c8 = st.columns(2)
        goals = list(GOALS)
        goal = c7.selectbox("Goal", goals, index=goals.index(existing.get("goal", goals[0])))
        diet = c8.selectbox("Diet preference", DIET_TYPES, index=DIET_TYPES.index(existing.get("diet", "Vegetarian")))
        allergies = st.multiselect("Food allergies / intolerances", ALLERGENS, default=existing.get("allergies", []))
        conditions = st.text_input("Health conditions (optional, for your own reference)", existing.get("health_conditions", ""))
        if st.form_submit_button("Save profile", type="primary"):
            if not name.strip():
                st.error("Please enter a name.")
            else:
                db.save_profile({"name": name.strip(), "age": age, "sex": sex, "height_cm": height, "weight_kg": weight,
                                 "activity": activity, "goal": goal, "diet": diet, "allergies": allergies,
                                 "health_conditions": conditions})
                db.set_weight(date.today(), weight)
                st.success("Profile saved.")
                st.rerun()

    prof = current_profile()
    if not prof:
        return
    t = daily_targets(prof)
    b = bmi(prof.weight_kg, prof.height_cm)
    st.subheader("Your estimated daily targets")
    cols = st.columns(6)
    cols[0].metric("BMI", b, bmi_category(b), delta_color="off", delta_arrow="off")
    cols[1].metric("BMR", f"{t['bmr']} kcal")
    cols[2].metric("Energy target", f"{t['kcal']} kcal")
    cols[3].metric("Protein", f"{t['protein']} g")
    cols[4].metric("Carbs / Fat", f"{t['carbs']} / {t['fat']} g")
    cols[5].metric("Fibre · Water", f"{t['fibre']} g · {t['water_ml']/1000:.1f} L")
    with st.expander("How these are calculated"):
        st.markdown(
            f"""
- **BMR** - Mifflin-St Jeor equation: 10×weight + 6.25×height − 5×age {'+ 5' if prof.sex == 'Male' else '− 161'} = **{t['bmr']} kcal**
- **Energy target** - BMR × activity factor ({ACTIVITY_LEVELS[prof.activity]}) {GOALS[prof.goal]:+d} kcal for your goal
- **Protein** - 1.0 g/kg body weight (1.2 g/kg when losing, 1.4 g/kg when gaining or very active)
- **Fat** - 27% of energy · **Carbohydrates** - the remaining energy · **Fibre** - 14 g per 1000 kcal
- **Water** - about 35 ml per kg body weight
- **BMI** categories use Asian cut-offs (overweight ≥ 23, obese ≥ 27.5), commonly used for Indian adults

These are population-level estimates; individual needs vary.
"""
        )


def page_tracking():
    header("Food & Meal Tracking", "Select a food, enter the quantity, and NUTRILIFE AI calculates its nutrition")
    prof = need_profile()
    if not prof:
        return
    pool = filter_foods(foods, prof.diet, prof.allergies)
    hidden = len(foods) - len(pool)
    with st.container(border=True):
        c1, c2 = st.columns([2, 1])
        cat = c2.selectbox("Category", ["All"] + sorted(pool["category"].unique()))
        options = pool if cat == "All" else pool[pool["category"] == cat]
        food = c1.selectbox("Food item", options["food"].tolist())
        row = foods.set_index("food").loc[food]
        c3, c4, c5, c6 = st.columns(4)
        unit = c3.radio("Quantity in", ["Servings", "Grams"], horizontal=True)
        if unit == "Servings":
            qty = c4.number_input(f"Servings ({row['serving_desc']} = {row['serving_g']:.0f} g)", 0.25, 20.0, 1.0, 0.25)
            grams = qty * row["serving_g"]
        else:
            grams = c4.number_input("Grams", 1.0, 2000.0, float(row["serving_g"]), 5.0)
        meal_type = c5.selectbox("Meal", ["Breakfast", "Lunch", "Snack", "Dinner"],
                                 index=min(max((datetime.now().hour - 6) // 4, 0), 3))
        when = c6.time_input("Time", value=datetime.now().time().replace(second=0, microsecond=0), step=300)
        n = nutrients_for(row, grams)
        gl = glycemic_load(row["gi"], n["carbs"])
        k = st.columns(7)
        k[0].metric("Quantity", f"{grams:.0f} g")
        for i, key in enumerate(NUTRIENTS, start=1):
            k[i].metric(NUTRIENT_LABELS[key].split(" (")[0], f"{n[key]:.0f}" if key == "kcal" else f"{n[key]:.1f} g")
        k[6].metric("Glycemic load", gl, f"GI {row['gi']:.0f}", delta_color="off", delta_arrow="off")
        if st.button("➕ Add to meal log", type="primary"):
            db.add_meal(sel_day, when.strftime("%H:%M"), meal_type, food, round(grams, 1), n, float(row["gi"]))
            st.toast(f"Added {food} to {meal_type}")
            st.rerun()
    if hidden:
        st.caption(f"{hidden} foods hidden based on your diet preference ({prof.diet}) and allergies.")

    st.subheader(f"Meal log · {sel_day:%d %b %Y}")
    meals = db.meals_on(sel_day)
    if meals.empty:
        st.caption("No foods logged for this day yet.")
        return
    for mt in ["Breakfast", "Lunch", "Snack", "Dinner"]:
        part = meals[meals["meal_type"] == mt]
        if part.empty:
            continue
        tot = part[NUTRIENTS].sum()
        with st.expander(f"**{mt}** · {tot['kcal']:.0f} kcal · P {tot['protein']:.0f} g · C {tot['carbs']:.0f} g · F {tot['fat']:.0f} g", expanded=True):
            for _, r in part.iterrows():
                c = st.columns([3, 1, 1, 1, 1, 1, 0.6])
                c[0].write(f"{r['time']} · {r['food']} ({r['grams']:.0f} g)")
                c[1].write(f"{r['kcal']:.0f} kcal")
                c[2].write(f"P {r['protein']:.1f}")
                c[3].write(f"C {r['carbs']:.1f}")
                c[4].write(f"F {r['fat']:.1f}")
                c[5].write(f"Fi {r['fibre']:.1f}")
                if c[6].button("🗑️", key=f"del_{r['id']}", help="Remove"):
                    db.delete_meal(r["id"])
                    st.rerun()
    tot = totals(meals)
    st.markdown(f"**Day total:** {tot['kcal']:.0f} kcal · Protein {tot['protein']} g · Carbs {tot['carbs']} g · "
                f"Fat {tot['fat']} g · Fibre {tot['fibre']} g")
    with st.expander("Browse the food database"):
        st.dataframe(foods.rename(columns={"kcal": "kcal/100g"}), width="stretch", hide_index=True)


def page_analysis():
    header("Nutrition Analysis", "Daily intake compared with your estimated targets, plus weekly trends")
    prof = need_profile()
    if not prof:
        return
    t = daily_targets(prof)
    meals = db.meals_on(sel_day)
    intake = totals(meals)
    gap = gap_analysis(intake, t)

    st.subheader("Intake vs target")
    fig = go.Figure()
    pct = gap["% of target"].fillna(0).clip(upper=160)
    colors = [CORAL if s == "Below target" else (AMBER if s == "Above target" else GREEN) for s in gap["Status"]]
    fig.add_bar(y=gap["Nutrient"], x=pct, orientation="h", marker_color=colors,
                text=[f"{c:g} / {tg:g}" for c, tg in zip(gap["Consumed"], gap["Target"])], textposition="auto")
    fig.add_vline(x=100, line_dash="dash", line_color=SLATE)
    fig.update_layout(height=300, xaxis_title="% of daily target", margin=dict(t=10, b=10), yaxis=dict(autorange="reversed"))
    st.plotly_chart(fig, width="stretch")
    st.dataframe(gap.drop(columns="key"), width="stretch", hide_index=True)

    c1, c2 = st.columns(2)
    with c1:
        st.subheader("Energy from macronutrients")
        if meals.empty:
            st.caption("Log meals to see the split.")
        else:
            fig2, ax = plt.subplots(figsize=(4.2, 4.2))
            vals = [intake["protein"] * 4, intake["carbs"] * 4, intake["fat"] * 9]
            ax.pie(vals, labels=list(MACRO_COLORS), colors=list(MACRO_COLORS.values()), autopct="%1.0f%%",
                   startangle=90, wedgeprops=dict(width=0.42, edgecolor="white"), textprops=dict(fontsize=10))
            ax.set_title("Share of calories (Matplotlib)", fontsize=10)
            st.pyplot(fig2, width="content")
            plt.close(fig2)
    with c2:
        st.subheader("Top contributors today")
        if not meals.empty:
            nut = st.selectbox("Nutrient", NUTRIENTS, format_func=lambda x: NUTRIENT_LABELS[x])
            top = meals.groupby("food")[nut].sum().sort_values(ascending=True).tail(6).reset_index()
            fig3 = px.bar(top, x=nut, y="food", orientation="h", color_discrete_sequence=[TEAL])
            fig3.update_layout(height=320, margin=dict(t=10, b=10), yaxis_title=None, xaxis_title=NUTRIENT_LABELS[nut])
            st.plotly_chart(fig3, width="stretch")

    st.subheader("Weekly trends")
    span = st.slider("Days", 7, 30, 14)
    hist = db.meals_between(sel_day - timedelta(days=span - 1), sel_day)
    if hist.empty:
        st.caption("No history yet.")
        return
    daily = hist.groupby("day")[NUTRIENTS].sum().reset_index()
    long = daily.melt(id_vars="day", value_vars=["protein", "carbs", "fat", "fibre"], var_name="Nutrient", value_name="grams")
    long["Nutrient"] = long["Nutrient"].map(lambda x: NUTRIENT_LABELS[x].split(" (")[0])
    fig4 = px.line(long, x="day", y="grams", color="Nutrient", markers=True,
                   color_discrete_map={"Protein": GREEN, "Carbohydrates": TEAL, "Fats": AMBER, "Dietary Fibre": SLATE})
    fig4.update_layout(height=320, margin=dict(t=10, b=10), xaxis_title=None)
    st.plotly_chart(fig4, width="stretch")
    avg = daily[NUTRIENTS].mean()
    cols = st.columns(5)
    for c, n in zip(cols, NUTRIENTS):
        c.metric(f"Avg {NUTRIENT_LABELS[n].split(' (')[0]}", f"{avg[n]:.0f}", f"{avg[n] / t[n] * 100 - 100:+.0f}% vs target",
                 delta_color="off", delta_arrow="off")


def page_recommend():
    header("Food Recommendations", "Suggestions that fit your diet, allergies and the gaps remaining in today's intake")
    prof = need_profile()
    if not prof:
        return
    t = daily_targets(prof)
    intake = totals(db.meals_on(sel_day))
    remaining = {n: t[n] - intake[n] for n in NUTRIENTS}
    c1, c2, c3 = st.columns(3)
    c1.metric("Calories remaining", f"{max(remaining['kcal'], 0):.0f} kcal")
    c2.metric("Protein remaining", f"{max(remaining['protein'], 0):.0f} g")
    c3.metric("Fibre remaining", f"{max(remaining['fibre'], 0):.0f} g")
    low_gi_default = any(w in prof.health_conditions.lower() for w in ["diab", "sugar", "glucose", "pcos", "insulin"])
    o1, o2 = st.columns(2)
    low_gi = o1.toggle("Prefer low glycemic-index foods", value=low_gi_default)
    n = o2.slider("Number of suggestions", 3, 12, 6)
    rec = recommend(foods, remaining, t, prof.diet, prof.allergies, prefer_low_gi=low_gi, top_n=n)
    if rec.empty:
        st.warning("No foods match your current diet and allergy filters.")
        return
    cols = st.columns(3)
    for i, r in rec.iterrows():
        with cols[i % 3].container(border=True):
            st.markdown(f"**{r['food']}**")
            st.caption(f"{r['category']} · {r['serving_desc']} ({r['serving_g']:.0f} g)")
            st.write(f"{r['serving_kcal']:.0f} kcal · P {r['serving_protein']} g · C {r['serving_carbs']} g · Fibre {r['serving_fibre']} g")
            st.markdown(f"✅ {r['why']}")
            if st.button("Add 1 serving", key=f"rec_{i}"):
                fr = foods.set_index("food").loc[r["food"]]
                db.add_meal(sel_day, datetime.now().strftime("%H:%M"), "Snack", r["food"], fr["serving_g"],
                            nutrients_for(fr, fr["serving_g"]), float(fr["gi"]))
                st.toast(f"Added {r['food']}")
                st.rerun()
    st.caption("Ranking: a content-based score that rewards filling remaining protein and fibre (then carbs and fat), "
               "penalises exceeding remaining calories, and optionally penalises high-GI foods.")


def page_reports():
    header("Medical Reports (OCR)", "Upload a lab report; text is extracted, parameters are parsed, and you verify them before saving")
    st.warning("Extracted values must be checked against the original report. Interpretation of results should be left "
               "to a qualified healthcare professional.", icon="⚠️")
    tab1, tab2 = st.tabs(["Upload & extract", "Saved results"])
    with tab1:
        up = st.file_uploader("Report file (PDF, PNG, JPG or TXT)", type=["pdf", "png", "jpg", "jpeg", "txt"])
        use_sample = st.button("Use a sample report")
        text, method, src = None, None, None
        if use_sample:
            st.session_state["ocr_text"] = (ocr.SAMPLE_REPORT, "sample text", "Sample report")
        if up is not None:
            key = f"{up.name}-{up.size}"
            if st.session_state.get("ocr_key") != key:
                with st.spinner("Extracting text..."):
                    try:
                        t, m = ocr.extract_text(up.getvalue(), up.name)
                        st.session_state["ocr_text"] = (t, m, up.name)
                        st.session_state["ocr_key"] = key
                    except Exception as e:  # noqa: BLE001
                        st.error(f"Could not read the file: {e}")
        if "ocr_text" in st.session_state:
            text, method, src = st.session_state["ocr_text"]
        if not text:
            if not ocr.tesseract_available():
                st.info("Tesseract OCR isn't installed here, so scanned images can't be read; PDFs with a text layer and TXT files still work.")
            return
        st.caption(f"Source: **{src}** · extraction method: {method}")
        with st.expander("Extracted text"):
            st.text(text[:5000])
        parsed = ocr.parse_lab_text(text)
        if parsed.empty:
            st.warning("No recognised lab parameters were found. You can add rows manually below.")
            parsed = pd.DataFrame([{"Test": "", "Value": None, "Unit": "", "Ref low": None, "Ref high": None,
                                    "Range source": "manual", "Source line": ""}])
        st.subheader("Step 5 · Verify extracted values")
        edited = st.data_editor(parsed, num_rows="dynamic", width="stretch", hide_index=True,
                                column_config={"Source line": st.column_config.TextColumn(disabled=True),
                                               "Range source": st.column_config.TextColumn(disabled=True)})
        edited = edited[edited["Test"].astype(str).str.strip() != ""]
        if not edited.empty:
            view = edited.copy()
            view["Flag"] = [ocr.flag(v, lo, hi) for v, lo, hi in zip(view["Value"], view["Ref low"], view["Ref high"])]
            st.dataframe(view[["Test", "Value", "Unit", "Ref low", "Ref high", "Range source", "Flag"]].style.map(
                lambda f: f"color: {CORAL}; font-weight:600" if f in ("Below range", "Above range") else "", subset=["Flag"]).format({"Value": "{:g}", "Ref low": lambda v: "" if pd.isna(v) else f"{v:g}",
                                         "Ref high": lambda v: "" if pd.isna(v) else f"{v:g}"}),
                width="stretch", hide_index=True)
            if (view["Range source"] == "typical").any():
                st.caption("'typical' = the report didn't print a range, so a common adult reference range was used. Labs differ.")
            notes = [(r["Test"], ocr.note_for(r["Test"])) for _, r in view.iterrows()
                     if r["Flag"] in ("Below range", "Above range") and ocr.note_for(r["Test"])]
            if notes:
                st.subheader("Nutrition awareness notes")
                for tname, note in notes:
                    st.markdown(f"<div class='nl-tip'><b>{tname}</b> - {note}</div>", unsafe_allow_html=True)
            rd = st.date_input("Report date", value=date.today(), key="rep_date")
            if st.button("💾 Save verified results", type="primary"):
                count = db.add_lab_results(rd, src, edited)
                st.success(f"Saved {count} results.")
                st.session_state.pop("ocr_text", None)
                st.session_state.pop("ocr_key", None)
    with tab2:
        labs = db.lab_results()
        if labs.empty:
            st.caption("No saved lab results yet.")
            return
        labs["Flag"] = [ocr.flag(v, lo, hi) for v, lo, hi in zip(labs["value"], labs["ref_low"], labs["ref_high"])]
        st.dataframe(labs.drop(columns="id"), width="stretch", hide_index=True)
        test = st.selectbox("Trend for test", sorted(labs["test"].unique()))
        tr = labs[labs["test"] == test].sort_values("report_date")
        fig = px.line(tr, x="report_date", y="value", markers=True, color_discrete_sequence=[GREEN])
        lo, hi = tr["ref_low"].dropna(), tr["ref_high"].dropna()
        if not lo.empty:
            fig.add_hline(y=lo.iloc[-1], line_dash="dot", line_color=SLATE, annotation_text="ref low")
        if not hi.empty:
            fig.add_hline(y=hi.iloc[-1], line_dash="dot", line_color=CORAL, annotation_text="ref high")
        fig.update_layout(height=300, margin=dict(t=10, b=10), xaxis_title=None, yaxis_title=tr["unit"].iloc[-1])
        st.plotly_chart(fig, width="stretch")
        reports = labs[["report_date", "source"]].drop_duplicates()
        choice = st.selectbox("Delete a saved report", ["—"] + [f"{d} · {s}" for d, s in reports.itertuples(index=False)])
        if choice != "—" and st.button("Delete report"):
            d, s = choice.split(" · ", 1)
            db.delete_lab_report(d, s)
            st.rerun()


def page_glucose():
    header("Glucose Monitoring", "Record glucose readings and see how they relate to your meals")
    with st.form("glucose", clear_on_submit=True):
        c1, c2, c3, c4 = st.columns(4)
        d = c1.date_input("Date", value=sel_day, max_value=date.today())
        tm = c2.time_input("Time", value=datetime.now().time().replace(second=0, microsecond=0), step=300)
        val = c3.number_input("Glucose (mg/dL)", 20.0, 600.0, 100.0, 1.0)
        ctx = c4.selectbox("Context", ["Fasting", "Before meal", "1 h after meal", "2 h after meal", "Bedtime", "Random"])
        note = st.text_input("Note (optional)")
        if st.form_submit_button("Add reading", type="primary"):
            ts = datetime.combine(d, tm)
            meals = db.meals_on(d)
            carbs = gl = 0.0
            if not meals.empty and "after" in ctx:
                mdt = pd.to_datetime(meals["day"] + " " + meals["time"])
                w = meals[(mdt <= ts - timedelta(minutes=45)) & (mdt >= ts - timedelta(hours=3))]
                carbs = float(w["carbs"].sum())
                gl = float((w["gi"] * w["carbs"] / 100).sum())
            db.add_glucose(ts, val, ctx, round(carbs, 1), round(gl, 1), note)
            st.success("Reading saved.")
    g = db.glucose()
    if g.empty:
        st.caption("No readings yet.")
        return
    days = st.slider("Show last N days", 3, 60, 14)
    g = g[g["ts"] >= pd.Timestamp(sel_day - timedelta(days=days - 1))]
    g = g[g["ts"] < pd.Timestamp(sel_day + timedelta(days=1))]
    if g.empty:
        st.caption("No readings in this window.")
        return
    fig = px.line(g, x="ts", y="value", markers=True, color_discrete_sequence=[SLATE])
    fig.update_traces(line=dict(width=1))
    for ctx_name, col in [("Fasting", GREEN), ("2 h after meal", CORAL), ("1 h after meal", AMBER)]:
        part = g[g["context"] == ctx_name]
        fig.add_scatter(x=part["ts"], y=part["value"], mode="markers", name=ctx_name, marker=dict(size=9, color=col))
    fig.add_hrect(y0=70, y1=140, fillcolor=GREEN, opacity=0.07, line_width=0, annotation_text="70-140 mg/dL",
                  annotation_position="top left")
    fig.update_layout(height=360, margin=dict(t=10, b=10), xaxis_title=None, yaxis_title="mg/dL", legend=dict(orientation="h"))
    st.plotly_chart(fig, width="stretch")
    c = st.columns(4)
    fast = g[g["context"] == "Fasting"]["value"]
    post = g[g["context"].str.contains("after")]["value"]
    c[0].metric("Readings", len(g))
    c[1].metric("Avg fasting", f"{fast.mean():.0f}" if not fast.empty else "—")
    c[2].metric("Avg post-meal", f"{post.mean():.0f}" if not post.empty else "—")
    c[3].metric("Range", f"{g['value'].min():.0f}–{g['value'].max():.0f}")

    pm = g[g["context"].str.contains("after") & (g["carbs_before"] > 0)]
    if len(pm) >= 3:
        st.subheader("Meal carbohydrates vs post-meal glucose")
        x_col = st.radio("X axis", ["carbs_before", "gl_before"], horizontal=True,
                         format_func=lambda x: "Carbs in prior meal (g)" if x == "carbs_before" else "Glycemic load of prior meal")
        fig2 = px.scatter(pm, x=x_col, y="value", trendline="ols" if _has_statsmodels() else None,
                          color_discrete_sequence=[TEAL], hover_data=["ts", "note"])
        fig2.update_layout(height=320, margin=dict(t=10, b=10), yaxis_title="Post-meal glucose (mg/dL)")
        st.plotly_chart(fig2, width="stretch")
        r = pm[[x_col, "value"]].corr().iloc[0, 1]
        st.caption(f"Correlation (Pearson r) = {r:.2f} across {len(pm)} readings. Correlation is not causation.")
    with st.expander("All readings"):
        for _, r in g.sort_values("ts", ascending=False).iterrows():
            cc = st.columns([2, 1, 2, 2, 0.5])
            cc[0].write(f"{r['ts']:%d %b %Y %H:%M}")
            cc[1].write(f"**{r['value']:.0f}**")
            cc[2].write(r["context"])
            cc[3].write(r["note"] or "")
            if cc[4].button("🗑️", key=f"g_{r['id']}"):
                db.delete_glucose(r["id"])
                st.rerun()
    st.caption("Informational monitoring only - readings and insights should not be used on their own for diagnosis or treatment.")


def _has_statsmodels() -> bool:
    try:
        import statsmodels  # noqa: F401
        return True
    except ImportError:
        return False


def page_ml():
    header("ML Glucose Prediction", "Experimental regression models estimating post-meal glucose from meal composition")
    st.info("Predictions are **experimental estimates** for learning and exploration, not medically reliable glucose forecasts.", icon="🧪")
    user = ml.build_user_dataset(db.all_meals(), db.glucose(), db.activities())
    n_user = len(ml.preprocess(user)) if not user.empty else 0
    options = ["Synthetic demo dataset"] + (["My logged data"] if n_user >= ml.MIN_USER_ROWS else [])
    src = st.radio("Training data", options, horizontal=True)
    if n_user < ml.MIN_USER_ROWS:
        st.caption(f"You have {n_user} paired meal + post-meal readings; {ml.MIN_USER_ROWS} are needed to train on your own data. "
                   "Log meals and a reading 1-3 h afterwards to build your dataset.")
    data = ml.synthetic_dataset() if src.startswith("Synthetic") else user

    with st.expander("1 · Dataset & preprocessing", expanded=False):
        clean = ml.preprocess(data)
        st.write(f"Rows: {len(data)} raw → {len(clean)} after removing duplicates, invalid targets and imputing missing features.")
        st.dataframe(clean.head(20), width="stretch", hide_index=True)

    st.subheader("2 · Model training & evaluation")
    test_size = st.slider("Test split", 0.15, 0.4, 0.25, 0.05)
    res, fitted = ml.evaluate_models(data, test_size=test_size)
    st.dataframe(res, width="stretch", hide_index=True)
    best = res.iloc[0]["Model"]
    st.caption(f"Best by RMSE: **{best}**. MAE/RMSE are in mg/dL; R² is the share of variance explained on unseen data.")
    c1, c2 = st.columns(2)
    with c1:
        f = fitted[best]
        dfp = pd.DataFrame({"Actual": f["y_test"], "Predicted": f["pred"]})
        fig = px.scatter(dfp, x="Actual", y="Predicted", color_discrete_sequence=[TEAL], title=f"{best}: predicted vs actual")
        lo, hi = dfp.min().min(), dfp.max().max()
        fig.add_shape(type="line", x0=lo, y0=lo, x1=hi, y1=hi, line=dict(dash="dash", color=SLATE))
        fig.update_layout(height=340, margin=dict(t=40, b=10))
        st.plotly_chart(fig, width="stretch")
    with c2:
        imp = ml.feature_importance(fitted[best]["model"])
        if imp is not None:
            fig = px.bar(imp, x="Importance", y="Feature", orientation="h", color_discrete_sequence=[GREEN], title="Feature influence")
            fig.update_layout(height=340, margin=dict(t=40, b=10))
            st.plotly_chart(fig, width="stretch")

    st.subheader("3 · Try a meal")
    model_name = st.selectbox("Model", list(ml.MODELS), index=list(ml.MODELS).index(best))
    cols = st.columns(4)
    carbs = cols[0].number_input("Carbs (g)", 0.0, 250.0, 60.0)
    fibre = cols[1].number_input("Fibre (g)", 0.0, 40.0, 5.0)
    protein = cols[2].number_input("Protein (g)", 0.0, 100.0, 15.0)
    fat = cols[3].number_input("Fat (g)", 0.0, 100.0, 12.0)
    cols = st.columns(4)
    gi = cols[0].slider("Average GI of meal", 20, 95, 60)
    base = cols[1].number_input("Glucose before meal (mg/dL)", 50.0, 300.0, 95.0)
    hour = cols[2].slider("Hour of meal", 5, 23, 13)
    act = cols[3].number_input("Activity today (min)", 0.0, 300.0, 0.0)
    pred = ml.predict_one(fitted[model_name]["model"], carbs=carbs, fibre=fibre, protein=protein, fat=fat,
                          glycemic_load=gi * carbs / 100, baseline_glucose=base, hour=hour, activity_minutes=act)
    rmse = float(res.set_index("Model").loc[model_name, "RMSE"])
    st.metric("Estimated ~2 h post-meal glucose", f"{pred:.0f} mg/dL", f"± {rmse:.0f} (model RMSE)", delta_color="off", delta_arrow="off")


ACTIVITIES_MET = {"Walking (slow)": 2.8, "Brisk walking": 4.3, "Running": 9.8, "Cycling": 7.5, "Yoga": 2.5,
                  "Strength training": 5.0, "Swimming": 6.0, "Dancing": 5.0, "Sports (badminton, football)": 6.5,
                  "Household chores": 3.0}


def page_lifestyle():
    header("Lifestyle Tracking", "Water, physical activity, sleep and body weight")
    prof = need_profile()
    if not prof:
        return
    t = daily_targets(prof)
    tw, ta, ts_, twt = st.tabs(["💧 Water", "🏃 Activity", "😴 Sleep", "⚖️ Weight"])
    with tw:
        w = db.water_on(sel_day)
        c1, c2 = st.columns([1, 2])
        c1.plotly_chart(progress_ring(w, t["water_ml"], "Water (ml)", TEAL), width="stretch", config={"displayModeBar": False})
        with c2:
            st.write(f"Target ≈ **{t['water_ml']} ml** (35 ml/kg)")
            b = st.columns(3)
            for col, ml_ in zip(b, [250, 500, 750]):
                if col.button(f"+ {ml_} ml", width="stretch"):
                    db.add_water(sel_day, ml_)
                    st.rerun()
            custom = st.number_input("Custom amount (ml)", 50, 2000, 300, 50)
            if st.button("Add custom"):
                db.add_water(sel_day, custom)
                st.rerun()
        wd = db.water_by_day().tail(14)
        if not wd.empty:
            fig = px.bar(wd, x="day", y="ml", color_discrete_sequence=[TEAL])
            fig.add_hline(y=t["water_ml"], line_dash="dash", line_color=SLATE)
            fig.update_layout(height=260, margin=dict(t=10, b=10), xaxis_title=None)
            st.plotly_chart(fig, width="stretch")
    with ta:
        with st.form("act", clear_on_submit=True):
            c1, c2 = st.columns(2)
            a = c1.selectbox("Activity", list(ACTIVITIES_MET))
            mins = c2.number_input("Duration (minutes)", 5, 600, 30, 5)
            kcal = ACTIVITIES_MET[a] * prof.weight_kg * mins / 60
            st.caption(f"Estimated energy: **{kcal:.0f} kcal** (MET {ACTIVITIES_MET[a]} × {prof.weight_kg} kg × {mins/60:.2f} h)")
            if st.form_submit_button("Log activity", type="primary"):
                db.add_activity(sel_day, a, mins, round(kcal))
                st.rerun()
        ac = db.activities()
        if not ac.empty:
            byday = ac.groupby(["day", "activity"])["minutes"].sum().reset_index().tail(40)
            fig = px.bar(byday, x="day", y="minutes", color="activity", color_discrete_sequence=[GREEN, TEAL, AMBER, CORAL, SLATE])
            fig.update_layout(height=280, margin=dict(t=10, b=10), xaxis_title=None, legend=dict(orientation="h"))
            st.plotly_chart(fig, width="stretch")
            last7 = ac[ac["day"] >= str(sel_day - timedelta(days=6))]
            st.metric("Active minutes, last 7 days", f"{last7['minutes'].sum():.0f} min", "WHO suggests ≥150 min/week moderate activity", delta_color="off", delta_arrow="off")
    with ts_:
        with st.form("sleep"):
            c1, c2 = st.columns(2)
            hrs = c1.number_input("Hours slept (night before)", 0.0, 16.0, 7.0, 0.25)
            q = c2.selectbox("Quality", ["Good", "Fair", "Poor"])
            if st.form_submit_button("Save sleep", type="primary"):
                db.set_sleep(sel_day, hrs, q)
                st.rerun()
        sl = db.sleep().tail(21)
        if not sl.empty:
            fig = px.bar(sl, x="day", y="hours", color="quality",
                         color_discrete_map={"Good": GREEN, "Fair": AMBER, "Poor": CORAL})
            fig.add_hrect(y0=7, y1=9, fillcolor=GREEN, opacity=0.08, line_width=0, annotation_text="7-9 h")
            fig.update_layout(height=280, margin=dict(t=10, b=10), xaxis_title=None)
            st.plotly_chart(fig, width="stretch")
            st.metric("Average sleep", f"{sl['hours'].mean():.1f} h")
    with twt:
        with st.form("weight"):
            kg = st.number_input("Weight (kg)", 25.0, 250.0, float(prof.weight_kg), 0.1)
            upd = st.checkbox("Also update my profile weight (recalculates targets)", value=True)
            if st.form_submit_button("Save weight", type="primary"):
                db.set_weight(sel_day, kg)
                if upd:
                    p = db.get_profile()
                    p["weight_kg"] = kg
                    db.save_profile(p)
                st.rerun()
        wt = db.weights()
        if len(wt) >= 1:
            wt["day"] = pd.to_datetime(wt["day"])
            wt["7-day avg"] = wt["kg"].rolling(4, min_periods=1).mean()
            fig = px.line(wt, x="day", y=["kg", "7-day avg"], markers=True, color_discrete_sequence=[SLATE, GREEN])
            fig.update_layout(height=300, margin=dict(t=10, b=10), xaxis_title=None, yaxis_title="kg", legend_title=None)
            st.plotly_chart(fig, width="stretch")
            if len(wt) >= 2:
                st.metric("Change over period", f"{wt['kg'].iloc[-1]:.1f} kg", f"{wt['kg'].iloc[-1] - wt['kg'].iloc[0]:+.1f} kg")


def page_settings():
    header("Data & Settings", "Sample data, export, and data management")
    c1, c2 = st.columns(2)
    with c1.container(border=True):
        st.markdown("**Load sample data**")
        st.caption("Replaces all data with a demo profile and two weeks of meals, glucose, water, activity, sleep and weight.")
        if st.button("Load sample data", type="primary"):
            load_demo(db, foods)
            st.success("Sample data loaded.")
            st.rerun()
    with c2.container(border=True):
        st.markdown("**Export your data**")
        st.download_button("Download all data (JSON)", db.export_json(), file_name="nutrilife_export.json", mime="application/json")
        m = db.all_meals()
        st.download_button("Download meal log (CSV)", m.to_csv(index=False), file_name="nutrilife_meals.csv", mime="text/csv",
                           disabled=m.empty)
    with st.container(border=True):
        st.markdown("**Delete all data**")
        st.caption("Removes your profile and every record stored in the local SQLite database.")
        ok = st.checkbox("I understand this cannot be undone")
        if st.button("Delete everything", disabled=not ok):
            db.clear_all()
            st.success("All data deleted.")
            st.rerun()
    st.divider()
    st.markdown(
        f"""
**About NUTRILIFE AI** · v1.0
Python · Streamlit · Pandas · NumPy · Matplotlib · Plotly · Scikit-learn · SQLite · CSV/JSON · Tesseract OCR
Food database: {len(foods)} foods (per-100 g values; approximate reference figures).
Data is stored locally in `data/nutrilife.db`. OCR available: {'yes' if ocr.tesseract_available() else 'no (install Tesseract)'}.

{DISCLAIMER}
"""
    )


ROUTES = dict(zip(PAGES, [page_dashboard, page_profile, page_tracking, page_analysis, page_recommend, page_reports,
                          page_glucose, page_ml, page_lifestyle, page_settings]))
ROUTES[page]()
