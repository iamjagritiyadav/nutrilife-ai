# NutriLife AI 2.0

**A local-first nutrition and wellness dashboard with experimental post-meal glucose-response research.**

NutriLife AI tracks daily food intake, 40 nutrient fields, measured glucose, lifestyle entries and user-verified lab reports. It includes an optional Gemini educational assistant and eight locally executed CatBoost regression models trained on CGMacros.

> Research prototype, not a medical device. Glucose simulations are hypothetical, not measurements or personalized medical predictions. Never use them to decide whether a food is safe, change medication, or replace a glucose test. No clinical or external validation has been performed.

## Features

- **Dashboard:** daily nutrient totals, seven-day trends, macro composition, food diary and wellness highlights.
- **Food diary:** 104 local foods (68 approximate legacy food entries and 36 USDA SR28 reference foods), searchable categories and nutrient sorting, custom foods and exact gram-based portion scaling. Live USDA FoodData Central lookup expands the catalog.
- **Macro and micronutrient analysis:** vitamins, minerals, fats and other components, visible data completeness; unknown values are never silently treated as zero.
- **Glucose journal:** user-entered measured readings with context and an actual-reading history chart, separate from research outputs.
- **Lifestyle diary:** water, sleep, activity and weight logs.
- **Lab reports:** manual entry, limited local text parser, optional Gemini text/image/PDF extraction with explicit consent and editable verification. No automatic diagnosis.
- **Gemini assistant:** general nutrition education through a server-side endpoint; no personal diary context is sent automatically.
- **Research lab:** peak-rise and positive 120-minute iAUC simulations across four input configurations. Empirical uncertainty and retrospective performance are displayed.
- **Data controls:** sample workspace, empty personal workspace, export local JSON and delete local records.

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
NutriLife_AI_V2/
├── public/
│   ├── index.html, style.css, app.js
│   ├── nutrients.js, inference.js
│   ├── data/foods.json, metrics.json
│   ├── models/              # 8 native CatBoost JSON exports
│   ├── manifest.json       # original preprocessing and calibration
│   └── parity_tests.json   # synthetic software fixtures from Kaggle
├── api/
│   ├── chat.js             # Gemini chat + consent-based document extraction
│   └── foods.js            # USDA search/detail proxy
├── research/
│   ├── models/             # 8 original joblib pipelines (not served publicly)
│   └── legacy_foods.csv
├── scripts/build.mjs, dev.mjs
├── tests/inference.test.mjs
├── package.json
└── vercel.json
```

## Testing

`npm test` checks exact preprocessing/tree inference parity with all eight exported Kaggle fixtures, rejection of missing inputs, portion math, missing-value handling, USDA normalization and missing-key behavior. Browser smoke tests covered all nine screens, adding a meal, logging measured readings, local lab extraction, running the actual model, storage persistence and responsive desktop/mobile layout.

The actual Gemini and USDA live provider calls need deployment credentials/network access to verify. The Vercel project has not been deployed by the author of this update.

## Privacy and data sources

- The personal workspace uses localStorage and has no account, cloud database or synchronization. Browser storage is **not encrypted**; use a private browser profile and export/deletion controls.
- Gemini transmits only explicitly submitted chat messages or a user-consented redacted report. Google processes these requests under its service terms. Do not send identifying or sensitive information.
- **CGMacros:** Gutierrez-Osuna, Kerr, Mortazavi & Das (2025), [CGMacros: a scientific dataset for personalized nutrition and diet monitoring](https://doi.org/10.13026/3z8q-x658), PhysioNet, v1.0.0. Dataset license: CC BY-NC-SA 4.0. This package is for noncommercial research/education; review the dataset and model redistribution conditions before commercial use or public redistribution.
- **USDA SR28:** USDA Agricultural Research Service, [National Nutrient Database for Standard Reference, Release 28](https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/methods-and-application-of-food-composition-laboratory/mafcl-site-pages/sr11-sr28). The offline 36-food subset preserves per-100 g reported values and original NDB identifiers from [the mirrored SR28 abbreviated CSV](https://github.com/buswedg/dataquest/blob/d13f56a1b8b7f9cf48197962858637c149f47107/Data%20Analysis%20with%20Pandas/Dataframe%20Basics/data/food_info.csv). Missing values are preserved. No mixing data from different recipes/preparations.
- **Live lookup:** [USDA FoodData Central API](https://fdc.nal.usda.gov/api-guide/). FoodData Central data are public domain. Food values are descriptive references, not measurements of an individual's meal; recipe, preparation and brand change nutrient composition.
- **Legacy local foods:** [NutriLife original catalog](https://github.com/iamjagritiyadav/nutrilife-ai/blob/main/data/foods.csv), approximate macros per 100 g; unverified tags are not allergy-safety guarantees.

**Author:** Jagriti Yadav
