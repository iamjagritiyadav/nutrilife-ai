# NutriLife AI 3.0

**A conversation-first nutrition and wellness dashboard with experimental meal-response ML.**

Describe what you ate or plan to eat in English, Hindi or Hinglish. NutriLife matches foods, estimates portions, calculates nutrients, explores glucose-response research and offers contextual nutrition guidance — without asking for glucose readings at every meal.

> Nonclinical research prototype. This is not a glucose monitor, diagnostic tool, or dietary treatment for diabetes. Never use model estimates to decide food safety, change medication or replace glucose testing. Individual diabetes care and dietary changes should be discussed with a qualified healthcare team.

## How it works

1. **Set up your profile once:** age, height, weight, calculated BMI, supported dataset sex category, optional existing health conditions and previously measured lab values. Profile persists locally. Research mode requires one-time opt-in; nutrition works without it.
2. **Describe a meal:** already eaten or planned. Local text matching works without an API; optional Gemini interpretation accepts natural language and a meal photo. Review transparent portion estimates. If a food cannot be matched, search USDA and select a reference without manually entering nutrients.
3. **Automatic nutrition:** calories, macros and available micronutrients from the 104-food local catalog and USDA FoodData Central. Unknown nutrients stay unknown, not zero.
4. **Experimental peak-rise range:** CatBoost A uses meal macros, age, sex, BMI and meal time without glucose input. C uses optional verified HbA1c and fasting glucose. Historical/random values are never substituted for pre-meal glucose. Unknown foods, incomplete nutrients and out-of-range inputs suppress the estimate.
5. **Gemini on the dashboard:** floating, meal-aware assistant, practical nonrestrictive nutrition ideas, and daily contextual summaries. Meal context is sent only when the user submits a chat; diagnosed conditions are shared only by explicit choice. No numerical disease-risk corrections, diagnoses or medical prescriptions.
6. **Daily insights:** confirm eaten meals together, track nutrient totals and past research estimates separately from measured glucose history. Planned meals remain outside the diary until confirmed eaten. Optional lab report extraction, measured readings and lifestyle journals remain available.

## Model applicability and uncertainty

The research models do **not** contain diagnosed disease status, medications, activity context or recipe-level variability as predictive features. The profile records conditions for context, not to invent condition-specific multipliers. The no-measurement model has a mean absolute error of approximately 34.7 mg/dL on seven held-out subjects and broad empirical intervals. The model is not clinically or externally validated, and real responses can lie outside the displayed range. No safe/unsafe food labels or guaranteed glucose reductions are produced. See [CDC diabetes meal planning](https://www.cdc.gov/diabetes/healthy-eating/diabetes-meal-planning.html) for general education.

## Model development

Source: [CGMacros v1.0.0](https://physionet.org/content/cgmacros/1.0.0/), a pilot multimodal nutrition/CGM dataset.

| Data partition | Meals | Participants |
| --- | ---: | ---: |
| Training | 450 | 19 |
| Calibration | 206 | 8 |
| Test benchmark | 156 | 7 |
| Total strict dataset | 812 | 34 |

Participant IDs do not overlap between partitions. More data were investigated in a sensitivity analysis; the stricter V1 dataset was retained. Eight CatBoost pipelines (two targets × four input profiles) were exported from the Kaggle notebook.

### Peak-rise retrospective benchmark

| Input configuration | MAE (mg/dL) | R² | Interval coverage |
| --- | ---: | ---: | ---: |
| A — Basic | 34.71 | 0.1124 | 80.77% |
| B — Premeal glucose | 30.80 | 0.3197 | 83.97% |
| C — Lab profile | 31.93 | 0.2870 | 78.21% |
| D — Full profile | 30.83 | 0.3196 | 78.21% |

R² is not classification accuracy. Historical interval coverage was below the nominal calibration level of 90%; the intervals are not guaranteed for new participants. The test set was inspected during development, so this is a retrospective benchmark, not a fresh external validation. Nutrients, demographics and measured glucose/lab inputs are incomplete proxies for individual response; clinical-use claims are unsupported.

The uploaded ZIP contained model JSON files, joblib pipelines, preprocessing configuration and prediction fixtures but no populated metrics CSV files. The aggregate metrics in `public/data/metrics.json` are transcribed from the notebook output provided by the project owner; the numerical feature-importance scores were not available, only leading-feature rankings from the chart. The code never fabricates estimates for missing measurements.

## Deploy on Vercel

1. Extract the ZIP. Copy its contents (including `package.json`, `vercel.json`, `public/`, `api/` and `scripts/`) into the root of the existing GitHub repository, replacing the obsolete Streamlit app. Preserve `.git` and commit history. Remove the old `app.py`, `requirements.txt`, `packages.txt`, `.streamlit/`, and obsolete Python code if not retaining it for historical reference.
2. In Vercel, import the updated repo or redeploy the existing project. Use **Framework Preset: Other**, root directory `./`, build command `npm run build`, output directory `dist`. The supplied `vercel.json` also declares the build and output settings.
3. In the Vercel project, open **Settings → Environment Variables** and add:
   - `GEMINI_API_KEY` — your private [Google AI Studio API key](https://aistudio.google.com/apikey). Required for Gemini chat and optional report extraction.
   - `GEMINI_MODEL` — optional explicit available Gemini model name. If omitted, the backend selects an available stable Flash model using Google's Models API.
   - `GEMINI_ACCESS_CODE` — optional shared code to protect AI access on a public demo. Recommended if the site is public; the frontend asks for the code only when configured.
   - `USDA_API_KEY` — optional [USDA FoodData Central API key](https://fdc.nal.usda.gov/api-guide/). Without this key, the public demo key is used with tighter limits; the local catalog works without it.
4. Redeploy after setting variables. The dashboard and model inference work even with no API keys. Gemini and USDA errors are reported clearly.

No API key belongs in GitHub, `public/`, or the browser. The AI endpoint has basic per-instance throttling and request limits, but this is not a distributed authentication or rate-limiting system. For broader public use, use access control, provider quota/billing limits and a shared rate limiter. Do not publish raw participant data.

## Local development (optional; Node.js only)

```bash
npm install
npm run dev
# Open http://localhost:4173
npm test
npm run build
```

Copy `.env.example` to `.env.local` to configure local APIs. No Python runtime, Streamlit server or model retraining is required to run the dashboard.

## Structure

```
NutriLife_AI_V3/
├── public/
│   ├── index.html, style.css, app.js
│   ├── nutrients.js, inference.js, smart-meal.js
│   ├── data/foods.json, metrics.json
│   ├── models/              # 8 native CatBoost JSON exports
│   ├── manifest.json       # original preprocessing and calibration
│   └── parity_tests.json   # synthetic software fixtures from Kaggle
├── api/
│   ├── chat.js             # Gemini chat + consent-based meal/photo/report extraction
│   └── foods.js            # USDA search/detail proxy
├── research/
│   ├── models/             # 8 original joblib pipelines (not served publicly)
│   └── legacy_foods.csv
├── scripts/build.mjs, dev.mjs
├── tests/                  # inference & smart meal tests
├── package.json
└── vercel.json
```

## Testing

`npm test` checks exact preprocessing/tree inference parity with all eight exported Kaggle fixtures, rejection of missing inputs, portion math, missing-value handling, USDA normalization and missing-key behavior. The updated suite adds Hindi/Hinglish meal parsing, unmatched food handling, actual no-glucose model inference, verified optional lab selection and mocked Gemini structured meal extraction. Browser smoke tests verify one-time profile persistence, automatic meal analysis, real local model inference, confirmed versus planned meals, contextual floating assistant and responsive layout. A/B/C/D model JSONs are unchanged.

Actual Gemini and USDA live provider calls require configured credentials and network access. Mocked provider tests do not constitute live verification. Existing Vercel configuration is unchanged.

## Privacy and data sources

- The personal workspace uses localStorage and has no account, cloud database or synchronization. Browser storage is **not encrypted**; use a private browser profile and export/deletion controls.
- Gemini receives opted-in food descriptions/photos for parsing, submitted messages with the meal/daily nutrition summary, and explicitly consented redacted documents or selected conditions. Profile measurements, full health notes and lab values are not automatically sent. Google processes these requests under its service terms. Avoid identifying or sensitive content. USDA search sends only the queried food phrase.
- **CGMacros:** Gutierrez-Osuna, Kerr, Mortazavi & Das (2025), [CGMacros: a scientific dataset for personalized nutrition and diet monitoring](https://doi.org/10.13026/3z8q-x658), PhysioNet, v1.0.0. Dataset license: CC BY-NC-SA 4.0. This package is for noncommercial research/education; review the dataset and model redistribution conditions before commercial use or public redistribution.
- **USDA SR28:** USDA Agricultural Research Service, [National Nutrient Database for Standard Reference, Release 28](https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/methods-and-application-of-food-composition-laboratory/mafcl-site-pages/sr11-sr28). The offline 36-food subset preserves per-100 g reported values and original NDB identifiers from [the mirrored SR28 abbreviated CSV](https://github.com/buswedg/dataquest/blob/d13f56a1b8b7f9cf48197962858637c149f47107/Data%20Analysis%20with%20Pandas/Dataframe%20Basics/data/food_info.csv). Missing values are preserved. No mixing data from different recipes/preparations.
- **Live lookup:** [USDA FoodData Central API](https://fdc.nal.usda.gov/api-guide/). FoodData Central data are public domain. Food values are descriptive references, not measurements of an individual's meal; recipe, preparation and brand change nutrient composition.
- **Legacy local foods:** [NutriLife original catalog](https://github.com/iamjagritiyadav/nutrilife-ai/blob/main/data/foods.csv), approximate macros per 100 g; unverified tags are not allergy-safety guarantees.

**Author:** Jagriti Yadav
