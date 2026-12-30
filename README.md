<div align="center">

# NutriLife AI

### AI-Powered Personalized Nutrition and Glucose Response Intelligence

*Turning everyday meals into actionable nutritional insights through machine learning and conversational AI.*

![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![CatBoost](https://img.shields.io/badge/CatBoost-FFCC00?style=for-the-badge&logoColor=black)
![Scikit-learn](https://img.shields.io/badge/Scikit--learn-F7931E?style=for-the-badge&logo=scikitlearn&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)

![Domain](https://img.shields.io/badge/Domain-HealthTech%20%26%20Applied%20AI-green)
![Models](https://img.shields.io/badge/ML%20Models-8-blue)
![Deployment](https://img.shields.io/badge/Deployment-Vercel-success)
![Status](https://img.shields.io/badge/Status-MVP%20Deployed-success)

**Developed by Jagriti Yadav**

[Overview](#1-overview) •
[Architecture](#3-system-architecture) •
[Model Performance](#4-model-development-and-performance) •
[Deployment](#7-deployment)

</div>

---

## 1. Overview

NutriLife AI is an intelligent nutrition and wellness platform designed to make daily meal analysis accessible through natural-language interaction.

The platform combines **CatBoost regression models**, food composition databases and Gemini-powered assistance to analyze consumed or planned meals, calculate nutritional intake and explore potential postprandial glucose responses.

Instead of manually entering every nutrient or glucose measurement, users create a profile once and describe their meals in everyday language. NutriLife calculates the available nutritional values, estimates an experimental glucose-response range and offers contextual nutrition education.

The system explores applications in preventive wellness, nutritional awareness and personalized nutrition research, including research relevant to diabetes.

**Keywords:** Applied AI, HealthTech, Machine Learning, Nutritional Intelligence, Glucose Response Modeling, Generative AI, Personalized Wellness.

---

## 2. Core Capabilities

| Module | Functionality |
|---|---|
| User Profiling | Saved age, height, weight, calculated BMI and optional health history |
| Conversational Meal Analysis | English, Hindi and Hinglish meal input with optional image upload |
| Nutrition Intelligence | Automatic analysis of calories, macronutrients and available micronutrients |
| Glucose Response Modeling | Experimental two-hour peak-rise estimation without requiring a glucose reading for each meal |
| Meal Planning | Analyze a proposed meal before eating and explore general balanced-meal ideas |
| Gemini Assistant | Context-aware floating AI assistant integrated into the dashboard |
| Daily Wellness Analytics | Confirmed meal history, nutrient totals and weekly intake visualization |
| Health Records | Optional lab reports, measured glucose history and lifestyle logging |

### Example Interaction

> I had two parathas and a cup of chai for breakfast.

NutriLife identifies reference foods, estimates portions, calculates nutrition, evaluates the applicable research model and presents contextual meal insights. Planned meals are not added to daily intake until confirmed as eaten.

---

## 3. System Architecture

```mermaid
flowchart LR
    A["Saved User Profile"] --> E["CatBoost Research Model"]
    B["Meal Text / Photo"] --> C["Food and Portion Identification"]
    C --> D["Nutrient Calculation"]
    F["Local Catalog / USDA"] --> D
    D --> E
    D --> G["Nutrition Dashboard"]
    E --> H["Experimental Glucose Range"]
    D --> I["Contextual Gemini Assistant"]
    G --> J["Confirmed Meal History"]
    H --> J

    style A fill:#F1F5F9,stroke:#64748B,color:#334155
    style B fill:#DBEAFE,stroke:#2563EB,color:#1E3A8A
    style C fill:#EDE9FE,stroke:#8B5CF6,color:#4C1D95
    style D fill:#DCFCE7,stroke:#16A34A,color:#14532D
    style E fill:#FEF3C7,stroke:#D97706,color:#78350F
    style F fill:#E0F2FE,stroke:#0284C7,color:#0C4A6E
    style G fill:#D1FAE5,stroke:#059669,color:#064E3B
    style H fill:#FEF3C7,stroke:#D97706,color:#78350F
    style I fill:#EDE9FE,stroke:#8B5CF6,color:#4C1D95
    style J fill:#D1FAE5,stroke:#059669,color:#064E3B
```

The ML models perform numerical glucose-response estimation, while Gemini supports meal interpretation and conversational education. Food values are calculated from reference data rather than generated arbitrarily by the LLM.

---

## 4. Model Development and Performance

The models were trained and evaluated on Kaggle using the [CGMacros dataset](https://physionet.org/content/cgmacros/1.0.0/), which contains continuous glucose monitoring and recorded meal information.

### Dataset Engineering

| Dataset Metric | Value |
|---|---:|
| Original Records | 687,580 |
| Original Meal Events | 1,706 |
| Original Participants | 45 |
| Curated Meal Samples | 812 |
| Curated Participants | 34 |
| Training Samples | 450 |
| Calibration Samples | 206 |
| Testing Samples | 156 |
| Participant Leakage | 0 |

### Model Architecture

Eight CatBoost regression models were developed across two prediction targets:

- Peak glucose rise within 120 minutes.
- Positive incremental area under the glucose curve (iAUC).

| Configuration | Input Features |
|---|---|
| Model A — Basic | Meal nutrients, age, sex, BMI, meal timing |
| Model B — Premeal | Basic features + measured premeal glucose |
| Model C — Lab Profile | Basic features + HbA1c and fasting glucose |
| Model D — Full Profile | Lab profile + measured premeal glucose |

The daily meal dashboard uses **Model A by default** and **Model C when optional verified lab values are available**. Models B and D remain available in the research interface.

### Peak Glucose Rise — Test Evaluation

| Model | MAE (mg/dL) | RMSE (mg/dL) | R² | Observed Interval Coverage |
|---|---:|---:|---:|---:|
| Basic (A) | 34.71 | 46.81 | 0.1124 | 80.77% |
| Premeal (B) | 30.80 | 40.99 | 0.3197 | 83.97% |
| Lab Profile (C) | 31.93 | 41.96 | 0.2870 | 78.21% |
| Full Profile (D) | 30.83 | 40.99 | 0.3196 | 78.21% |

*Retrospective evaluation on 156 meals from seven held-out participants. The test set was examined during development; this is not independent clinical validation. Observed coverage was below the nominal 90% calibration target; empirical intervals do not guarantee individual coverage.*

[Model Artifacts](public/models/) • [Preprocessing Configuration](public/manifest.json) • [Evaluation Metrics](public/data/metrics.json)

---

## 5. Technology Stack

<div align="center">

<img src="https://skillicons.dev/icons?i=python,sklearn,js,html,css,nodejs,github,vercel&perline=8" alt="Technology Stack"/>

</div>

| Technology | Application |
|---|---|
| Python / Scikit-learn | Data engineering, preprocessing and model evaluation |
| CatBoost | Glucose-response regression |
| Gemini API | Meal interpretation, contextual assistant and optional report extraction |
| USDA FoodData Central | Food composition and nutrient lookup |
| JavaScript / HTML / CSS | Responsive dashboard and browser-based inference |
| Node.js | Serverless API integration |
| localStorage | Local user profiles and meal history |
| Kaggle | Training and experimentation |
| Vercel | Web deployment |

---

## 6. Application Interface

The responsive dashboard follows a meal-first workflow:

1. Complete the user profile once.
2. Describe an eaten or planned meal.
3. Review the identified foods and estimated portions.
4. Explore nutrition, experimental glucose-response results and contextual Gemini guidance.
5. Confirm eaten meals to update daily and weekly analytics.

The application supports 104 built-in foods, 40 nutrient fields and optional USDA lookup. Unavailable nutrient values remain explicitly unknown.

---

## 7. Deployment

| Component | Implementation |
|---|---|
| Web Application | Vercel |
| AI Integration | Google Gemini API |
| ML Inference | Local browser-based CatBoost |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Software Tests | 19 passed |

**[Vercel Deployment](https://vercel.com/jagriti-yadavs-projects/nutrilife-ai/34q4bzmVaegDcXAd5cdReBqFw81n)**

### Run Locally

```bash
git clone https://github.com/iamjagritiyadav/nutrilife-ai.git
cd nutrilife-ai
npm install
npm run dev
```

Open `http://localhost:4173`.

### Environment Variables

Configure the following in Vercel or a local `.env.local` file using [the example](.env.example):

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini assistant and optional AI extraction |
| `USDA_API_KEY` | Optional expanded food database access |
| `GEMINI_MODEL` | Optional Gemini model selection |
| `GEMINI_ACCESS_CODE` | Optional shared access code for public demos |

```bash
npm test
npm run build
```

Keep API keys server-side and out of the repository. The core nutrition dashboard and local model inference do not require Gemini. Live provider functionality depends on valid API credentials and available quotas.

---

## 8. Research Scope and Data Sources

NutriLife AI is a nonclinical research and wellness MVP. Its glucose-response estimates are not measurements, diagnoses, or evidence that a meal is safe for an individual. The models do not include disease status, medications or all factors affecting glucose response; they should not replace glucose testing or professional care.

Profiles and history are stored in browser localStorage, which is not encrypted. Gemini receives explicitly submitted content and meal context; health conditions are shared only by choice.

- [CGMacros v1.0.0](https://physionet.org/content/cgmacros/1.0.0/) — CGM and meal-response research; CC BY-NC-SA 4.0.
- [USDA FoodData Central](https://fdc.nal.usda.gov/) — Food composition references.
- [Legacy NutriLife food catalog](research/legacy_foods.csv) — Approximate local food composition values.
- [USDA Standard Reference Release 28](https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/methods-and-application-of-food-composition-laboratory/mafcl-site-pages/sr11-sr28) — Offline nutrient reference subset.

---

<div align="center">

### Developed by Jagriti Yadav

*Making nutrition intelligence more accessible through machine learning, conversational AI and human-centered wellness technology.*

</div>
