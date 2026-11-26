# NUTRILIFE AI
**An Intelligent Personalized Nutrition and Metabolic Health Monitoring System**

A Python + Streamlit web application for personalized nutrition tracking, nutritional gap analysis,
medical-report OCR, glucose monitoring, machine-learning based glucose-response estimation and lifestyle tracking.

> NUTRILIFE AI is for nutritional awareness only. It does not provide medical diagnosis or treatment.

---

## Quick start

```bash
cd nutrilife-ai
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
streamlit run app.py
```

The app opens at (https://nutrilife-ai-vq52jmatsphtp5fb68ygjs.streamlit.app/). Go to **⚙️ Data & Settings → Load sample data** to explore every
screen with two weeks of demo data, or create your own profile under **👤 Profile & Targets**.

### OCR (optional, for scanned images / scanned PDFs)
Text-based PDFs and `.txt` reports work without anything extra. To read **images** you also need the
Tesseract engine:

| OS | Command |
|---|---|
| Windows | Install from https://github.com/UB-Mannheim/tesseract/wiki and add it to PATH |
| macOS | `brew install tesseract` |
| Ubuntu/Debian | `sudo apt install tesseract-ocr` |

Try it with `samples/sample_lab_report.png`.

### Run the tests
```bash
python -m pytest -q tests
```

---

## Modules

| Screen | What it does |
|---|---|
| 🏠 Dashboard | Progress rings for calories, protein, carbs, fat and fibre; BMI, water, latest glucose, sleep; daily insights; 7-day calorie trend; macro split |
| 👤 Profile & Targets | Age, sex, height, weight, activity, goal, diet type and allergies → BMI, BMR (Mifflin-St Jeor), energy, macro, fibre and water targets |
| 🍽️ Food & Meal Tracking | Pick a food (filtered by diet/allergies), quantity in servings or grams, live nutrient + glycemic-load preview, meal log by breakfast/lunch/snack/dinner |
| 📊 Nutrition Analysis | % of target per nutrient, gap table, macro energy split (Matplotlib), top contributing foods, multi-day trends |
| 🥗 Food Recommendations | Content-based ranking of foods that fill today's remaining protein/fibre gaps without overshooting calories; optional low-GI preference |
| 🧾 Medical Reports (OCR) | Upload PDF/image/TXT → text extraction (PDF text layer or Tesseract) → regex parsing of 17 common tests with units and reference ranges → **editable verification table** → save → trends |
| 🩸 Glucose Monitoring | Log readings with context; auto-links carbs and glycemic load of meals eaten 45 min–3 h earlier; time-series chart; carbs-vs-glucose scatter with correlation |
| 🤖 ML Glucose Prediction | Preprocessing → Linear Regression / Random Forest / Gradient Boosting → MAE, MSE, RMSE, R² → predicted-vs-actual and feature influence → "try a meal" estimator. Uses your own data once 15 meal+post-meal pairs exist, otherwise a synthetic demo dataset |
| 🏃 Lifestyle Tracking | Water (quick-add), activity with MET-based energy estimate, sleep with quality, weight with trend and optional profile update |
| ⚙️ Data & Settings | Load sample data, export JSON/CSV, delete all data |

## Project structure

```
nutrilife-ai/
├── app.py                    # Streamlit UI (all pages)
├── nutrilife/
│   ├── nutrition.py          # BMI, BMR, TDEE, targets, nutrient scaling, gap analysis, diet filters
│   ├── db.py                 # SQLite storage layer (profile, meals, glucose, water, activity, sleep, weight, labs)
│   ├── ocr.py                # Text extraction + lab parameter parsing and flagging
│   ├── ml.py                 # Dataset building, preprocessing, model training/evaluation, prediction
│   ├── recommend.py          # Food recommendation scoring and daily insights
│   └── demo.py               # Sample data generator
├── data/
│   ├── foods.csv             # 69 foods (Indian + general), per-100 g values, serving size, GI, diet tag, allergens
│   └── nutrilife.db          # Created automatically on first run
├── samples/                  # Sample lab report (PNG + TXT) for OCR testing
├── tests/test_nutrilife.py   # 17 unit tests
├── .streamlit/config.toml    # Theme
└── requirements.txt
```

## Key formulas

- **BMI** = weight(kg) / height(m)²; Asian cut-offs (overweight ≥ 23, obese ≥ 27.5)
- **BMR** (Mifflin-St Jeor) = 10W + 6.25H − 5A + 5 (male) / − 161 (female)
- **Energy target** = BMR × activity factor (1.2 – 1.9) + goal adjustment (−400 / 0 / +300 kcal), with a floor of 1200/1500 kcal
- **Protein** = 1.0 g/kg (1.2 when losing, 1.4 when gaining or very active) · **Fat** = 27% of energy · **Carbs** = remainder · **Fibre** = 14 g / 1000 kcal · **Water** ≈ 35 ml/kg
- **Nutrients eaten** = per-100 g value × grams / 100 · **Glycemic load** = GI × carbs(g) / 100
- **Activity energy** = MET × weight(kg) × hours

## Notes and limitations

- Food values in `data/foods.csv` are approximate reference figures (per 100 g, as eaten); add rows to extend the database.
- Lab ranges are taken from the report when printed; otherwise a typical adult range is shown and labelled "typical". Labs differ.
- ML predictions are experimental estimates whose quality depends on the amount and quality of data, not medical forecasts.
- All data stays local in `data/nutrilife.db`. Set the `NUTRILIFE_DB` environment variable to use a different database file.
