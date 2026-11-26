# VayuGuard — Urban Air Quality & Winter Smog Assistant

> **Chosen Vertical:** `[Challenge 6] Urban Air Quality Assistant`  
> Built for **#BuildwithAI / Hack2skill** — combining deterministic environmental health science, real-time air quality & boundary-layer meteorology, SQLite/LibSQL persistence, and structured **Gemini (`gemini-3.1-flash-lite` + resilient cascade)** planning to protect households from winter thermal inversions and indoor/outdoor PM2.5 exposure.

---

## 1. Problem Statement & Real-World Context

Urban winter smog crises are not just high outdoor AQI numbers—they are **meteorological traps coupled with indoor exposure amplification**:

1. **Winter Thermal Inversions:** Cold, dense surface air becomes capped beneath a warmer atmospheric layer (`low` boundary layer height + calm winds). Emissions from tailpipes, diesel generators, solid-fuel/biomass heating, and domestic cooking accumulate near breathing height during overnight and early-morning hours, creating acute PM2.5 and NO2 spikes even when daily averages look moderate.
2. **Indoor/Outdoor PM2.5 Coupling:** Outdoor fine particulate matter (PM2.5) infiltrates homes through windows and building gaps (typically 40%–75% infiltration depending on sealing), while indoor sources—cooking without exhaust hoods, incense, candles, and unvented stoves—can push indoor PM2.5 *higher* than outdoor levels.
3. **Unequal Household Vulnerability:** A single city-wide AQI number hides huge dose differences across a family. Infants/children, pregnant individuals, older adults, people with asthma/COPD, and outdoor workers inhale dramatically different effective burdens depending on minute ventilation (`L/min`), schedule timing, filtration, and respiratory protection.
4. **Actionability Gap:** Generic "stay indoors" alerts fail to answer practical daily questions: *When is the cleanest 2-hour window to cross-ventilate? How much PM2.5 dose does a DIY Corsi-Rosenthal box or N95 mask actually avoid for my asthmatic parent? Which commute or stove switch cuts both family inhalation and neighborhood emissions?*

**VayuGuard** closes this gap with an **Atmospheric Civic Command** workspace grounded in peer-reviewed environmental science and inspectable Gemini structured generation.

---

## 2. Approach, Architecture & Scientific Logic

### Core Design Principle: Deterministic Science + Grounded GenAI
Large language models should **personalize, explain, and synthesize**—not invent toxicological numbers. VayuGuard strictly separates:
- **Deterministic Environmental Engine (`src/domain/**`):** Computes all AQI sub-indices, WHO exceedance ratios, thermal inversion risk scores, ventilation windows, EPA inhaled doses, indoor/outdoor infiltration estimates, DEFRA/EPA emission reductions, and Berkeley Earth cigarette-equivalent heuristics using pure, unit-tested TypeScript formulas.
- **Grounded GenAI Layer (`src/lib/services/gemini.ts`):** Sends the pre-computed telemetry and household profile to `@google/genai` (`gemini-3.1-flash-lite`, with automatic failover across `gemini-3.5-flash-lite` and `gemini-3.6-flash` on transient `503`/`404` responses) with strict JSON Schema enforcement (`z.toJSONSchema()` + post-parse `Zod` validation), while capturing real **Prompt Telemetry** (`model`, `aiMode`, `latencyMs`, `systemPromptPreview`, `contextDigest`, `schemaEnforced`).

### Scientific Standards & Equations Used

| Domain | Standard / Reference | Implementation Details |
| :--- | :--- | :--- |
| **Health Benchmarks** | **WHO 2021 Global Air Quality Guidelines** | PM2.5: `15 µg/m³` (24h) / `5 µg/m³` (annual); PM10: `45 µg/m³` (24h) / `15 µg/m³` (annual); NO2: `25 µg/m³` (24h) / `10 µg/m³` (annual); SO2: `40 µg/m³` (24h); CO: `4 mg/m³` (24h); O3: `100 µg/m³` (8h). |
| **US AQI** | **US EPA May 2024 Revised PM2.5 Breakpoints** | Piecewise linear interpolation (`0.0–9.0` Good `0–50`, `9.1–35.4` Moderate `51–100`, `35.5–55.4` USG `101–150`, `55.5–125.4` Unhealthy `151–200`, `125.5–225.4` Very Unhealthy `201–300`, `225.5–325.4` & `325.5–500.4` Hazardous `301–500`), plus standard EPA breakpoints for PM10, NO2, O3, SO2, and CO. |
| **India NAQI** | **India CPCB National Air Quality Index** | Sub-index breakpoints across 6 categories (*Good*, *Satisfactory*, *Moderately Polluted*, *Poor*, *Very Poor*, *Severe*), e.g. PM2.5 `0–30 / 31–60 / 61–90 / 91–120 / 121–250 / >250 µg/m³`. |
| **Inhaled Dose** | **US EPA Exposure Factors Handbook** | `Dose (µg) = C (µg/m³) × VE (m³/min) × t (min)`, using minute ventilation `VE` tiers (`8 L/min` rest, `20 L/min` light activity, `70 L/min` vigorous exertion) and sensitivity dose multipliers (`general: 1.0`, `elderly: 1.1`, `pregnant: 1.15`, `outdoor_worker: 1.2`, `asthma_copd: 1.25`, `infant_child: 1.3`). |
| **Indoor Air & Filtration** | **I/O Infiltration Ratios & Source Additions** | Indoor/Outdoor ratios: `0.75` natural open windows, `0.40` sealed windows, `0.30` central filtered HVAC, `0.15` active HEPA or DIY Corsi-Rosenthal (MERV-13), `0.10` dual HEPA + Corsi-Rosenthal; indoor source additions: incense (`+45 µg/m³`), candles (`+12 µg/m³`), unvented gas cooking (`+35 µg/m³`; `+10` with hood), solid biomass (`+90 µg/m³`; `+45` with hood). |
| **Mask Filtration** | **Assigned Protection Factor Model** | Outdoor filtration efficiency: `0%` (none), `40%` (surgical mask), `95%` (fit-worn N95/KN95 respirator). |
| **Emissions & Co-Benefits** | **DEFRA / US EPA Emission Factors** | Weekly `kg CO2e`, `mg PM2.5`, and `mg NOx` avoided by shifting daily commute (`car_petrol_diesel`, `two_wheeler`, `car_ev`, `public_transit`, `walk_cycle`, `work_from_home`) and cooking fuel (`lpg_gas`/`piped_natural_gas`/`biomass_solid_fuel` → `induction_electric`), scaled to a 100-home neighborhood/RWA projection. |
| **Risk Heuristic** | **Berkeley Earth Cigarette-Equivalent** | `22 µg/m³` 24-hour PM2.5 ≈ `1` cigarette/day equivalent epidemiological mortality risk rule of thumb — **always accompanied by an explicit scientific caveat** noting it compares long-term relative mortality risk rather than chemical toxicity or nicotine equivalence. |

### System Architecture

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ Next.js App Router UI (src/app/page.tsx + src/components/**)              │
│  • City Search + US EPA 2024 / India CPCB NAQI Toggle + 24h SVG/Table     │
│  • Household Vulnerability Profile Manager (SQLite/LibSQL persisted)      │
│  • Gemini Action Plan Tabs + Inspectable Prompt Telemetry Drawer          │
│  • Interactive Direct Impact Simulator + Community Action Tracker         │
│  • Grounded GenAI Q&A Assistant + High-Contrast & Simple Senior Modes     │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    │ Zod-validated JSON APIs (src/app/api/*)
┌───────────────────────────────────▼───────────────────────────────────────┐
│ Application, Provider & Security Layer (src/lib/**, src/server/**)        │
│  • air-quality.ts + src/server/providers/air-quality/: Google AQ/Maps OR  │
│    zero-key Open-Meteo + 15-min lat/lon TTL cache + seasonal fallback     │
│  • gemini.ts / plan-service.ts / chat-service.ts: @google/genai           │
│    (gemini-3.1-flash-lite + cascade) JSON schema + deterministic fallback │
│  • src/server/security/ + src/errors/ + src/server/http/: rate limiter    │
│    (429 + Retry-After), injection sanitizer, secret redaction, API wrapper│
└───────────────┬───────────────────────────────────────────┬───────────────┘
                │                                           │
┌───────────────▼────────────────────┐   ┌──────────────────▼───────────────┐
│ Scientific Domain (src/domain/**)  │   │ Persistence (src/db/**)          │
│  • constants.ts, aqi.ts,           │   │  • Drizzle ORM + @libsql/client  │
│    exposure.ts, emissions.ts       │   │  • Tables: household_profiles,   │
│  • Pure deterministic calculations │   │    air_quality_snapshots,        │
│    (zero LLM math hallucinations)  │   │    routine_plans, action_logs,   │
└────────────────────────────────────┘   │    chat_messages                 │
                                         └──────────────────────────────────┘
```

---

## 3. How the Solution Works & GenAI Usage

1. **Live Air Quality & Thermal Inversion Detection:** Search any city (e.g., *New Delhi*, *Bengaluru*, *London*, *Salt Lake City*) or toggle between `US EPA 2024` and `India CPCB NAQI`. VayuGuard retrieves hourly pollutant levels (`PM2.5`, `PM10`, `NO2`, `O3`, `SO2`, `CO`) alongside temperature, wind speed, and boundary-layer height (`m`) to compute **Inversion Trap Risk** and highlight the optimal **Best Ventilation Window** in both an SVG trend chart and an accessible data table.
2. **Household Vulnerability Profiling:** Families configure their home ventilation, HEPA/Corsi-Rosenthal purifier availability, stove/exhaust setup, daily commute, incense/candle habits, and household members with vulnerability tags (`infant_child`, `elderly`, `asthma_copd`, `pregnant`, `outdoor_worker`, `general`). Seeded profiles persist in SQLite/LibSQL (`household_profiles`).
3. **Structured Gemini Smog Action Plans:** Clicking **Generate Smog Action Plan** sends a sanitized, delimited household + live telemetry context digest to `gemini-3.1-flash-lite` (with automatic failover to `gemini-3.5-flash-lite` / `gemini-3.6-flash`) using `responseMimeType: "application/json"` and `responseJsonSchema` (`GeneratedSmogPlan`). Outputs populate four structured views:
   - **Low-Emission Daily Routine** (time-windowed actions mapped to sensitive members)
   - **Indoor Air Quality Hacks** (free/DIY/moderate interventions with safety notes)
   - **Sustainable Alternatives** (quantified weekly CO2e, PM2.5, and NOx reductions)
   - **Community / RWA Advisory** (copy-ready neighborhood/school bulletin with 100-home impact projection)
4. **Prompt Telemetry & Grounding Transparency:** Users and reviewers can expand the **Inspect GenAI Prompt & Grounding** drawer to audit exact `model`, `aiMode` (`gemini-live` vs. `deterministic-fallback`), `latencyMs`, `schemaEnforced`, `contextDigest`, and `systemPromptPreview`.
5. **Interactive "Direct Impact" Simulator & Persistent Tracker:** Toggling masks (`None` / `Surgical` / `N95-KN95`), HEPA/Corsi-Rosenthal filtration, window sealing, exhaust hood use, incense elimination, transit/EV shifting, or induction cooking immediately recalculates before/after indoor PM2.5, per-member µg dose avoided, cigarette-equivalent reduction, and CO2e saved—and logs committed actions to SQLite (`action_logs`) across reloads.
6. **Grounded GenAI Smog Copilot:** Conversational Q&A answers household-specific smog questions grounded in the active city report and profile, displaying a cited metric digest and follow-up question suggestions.

---

## 4. Security, Privacy & Accessibility

- **HTTP Security Headers (`next.config.ts`):** `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and strict `Permissions-Policy`.
- **Input Validation & AI Abuse Controls:** All API payloads are validated with strict `zod` schemas (`src/types/contracts.ts`); AI endpoints enforce a sliding-window per-IP rate limiter (`429` + `Retry-After`) and prompt-injection delimiting/control-character sanitization; error responses never expose stack traces or API keys.
- **Server-Only Secrets (`src/config/env.ts`):** Guards against client-side import; `.env` and `*.db` files are gitignored and audited by `scripts/check-repo.mjs`.
- **WCAG 2.1 AA Accessibility:** Skip-to-main link, single `<h1>`, semantic landmarks, `:focus-visible` outlines, color + icon + text status pairing (never color-alone), `aria-live="polite"` chat updates, SVG chart paired with a toggleable HTML table, **High-Contrast Mode**, **Simple Senior Mode**, and automated `@axe-core/playwright` (`AxeBuilder`) verification asserting 0 serious/critical violations.

---

## 5. Documented Assumptions & Limitations

1. **Steady-State Box Model for Indoor PM2.5:** Indoor concentration uses representative I/O infiltration multipliers (`0.75` open, `0.40` sealed, `0.15` HEPA/Corsi-Rosenthal) plus additive indoor source burdens rather than a full multi-zone CFD airflow solver. Actual indoor PM2.5 varies with building envelope leakage, room volume, and purifier CADR.
2. **Mask Efficiency Assumes Proper Fit:** The `95%` reduction modeled for N95/KN95 respirators reflects rated filtration media performance with an effective facial seal; loose fit or beard interference lowers real-world protection.
3. **Cigarette-Equivalent Heuristic Caveat:** Berkeley Earth's `22 µg/m³` PM2.5 ≈ 1 cigarette/day equivalence is strictly an epidemiological long-term mortality risk comparison, **not** an equivalence of chemical constituents, addictive substances, or acute respiratory triggers.
4. **Upstream Data & Offline Graceful Degradation:** When `GOOGLE_MAPS_API_KEY` is omitted, VayuGuard uses live zero-key Open-Meteo Geocoding, Air Quality, and Weather APIs (`15-minute` server cache). If offline or rate-limited upstream, it falls back transparently to a labeled `deterministic-fallback` seasonal estimate.
5. **GenAI Optionality:** If `GEMINI_API_KEY` is unset or unreachable, the app never blocks—it transparently switches `aiMode` to `deterministic-fallback` using `buildDeterministicBaselinePlan` and `answerQuestionDeterministically` from `src/domain`.
6. **Medical Disclaimer:** VayuGuard provides environmental health decision support and exposure estimation, **not** clinical medical advice. Individuals with asthma, COPD, cardiovascular disease, or pregnancy complications should follow their physician's action plan.

---

## 6. Local Setup & Environment Configuration

### Prerequisites
- **Node.js** `22+` (verified locally on `v26.13.0` and CI `22`)
- **npm** `10+`

### Installation & Running Locally

```bash
git clone <your-repo-url>
cd H2S
npm install
cp .env.example .env.local   # Optional: app runs zero-key with deterministic/Open-Meteo fallbacks
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment Variables (`.env.example`)

| Variable | Required? | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | *(unset)* | Enables live `@google/genai` structured plans & chat (`gemini-live`); falls back to deterministic domain engine when unset. |
| `GEMINI_MODEL` | Optional | `gemini-3.1-flash-lite` | Primary Gemini model ID used by `@google/genai` (auto-cascades to `gemini-3.5-flash-lite` / `gemini-3.6-flash` on transient unavailability). |
| `GOOGLE_MAPS_API_KEY` | Optional | *(unset)* | Enables Google Maps Geocoding + Google Air Quality API; falls back to zero-key Open-Meteo live telemetry when unset. |
| `DATABASE_URL` | Optional | `file:./data/vayuguard.db` | LibSQL / SQLite connection string (auto-creates local directory; resolves `file:/tmp/vayuguard.db` when `VERCEL=1`). |
| `DATABASE_AUTH_TOKEN` | Optional | *(unset)* | Auth token for remote Turso / LibSQL deployments. |

---

## 7. Testing, Verification & Repository Constraints

| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Strict TypeScript verification (`tsc --noEmit`, `strict: true`, `noUncheckedIndexedAccess: true`) |
| `npm run lint` | ESLint (`eslint-config-next/core-web-vitals` + `typescript`) |
| `npm run test:unit` | Vitest unit tests (domain formulas, breakpoints, security, services) & API integration tests (`:memory:` SQLite) |
| `npm run build` | Production Next.js build |
| `npm run test:e2e` | Playwright end-to-end tests + `@axe-core/playwright` WCAG 2.1 AA audit against production server (`127.0.0.1:3099`) |
| `npm run check:repo` | Enforces single `main` branch, `< 10 MB` tracked/non-ignored repo size, and zero tracked `.env`/`.db` files |
| `npm run test:all` | Runs the complete verification chain (`typecheck && lint && test:unit && build && test:e2e && check:repo`) |

> **Repository Constraints:** Single git branch (`main`) and tracked/non-ignored repository footprint strictly `< 10 MB`.

---

## 8. Deployment Guide

VayuGuard can be deployed directly to **Vercel**, **Render**, or **Google Cloud Run**:

1. **Vercel (with Turso LibSQL recommended for persistent production DB):**
   - Set `DATABASE_URL` (e.g., `libsql://your-db.turso.io`) and `DATABASE_AUTH_TOKEN`, plus `GEMINI_API_KEY` (and optionally `GOOGLE_MAPS_API_KEY`).
   - Note: If `DATABASE_URL` uses a local `file:./...` path under `VERCEL=1`, `src/db/client.ts` automatically redirects to `file:/tmp/vayuguard.db` to avoid read-only filesystem errors (ephemeral per serverless instance).
2. **Render / Cloud Run (Node.js Container or Web Service):**
   - Build command: `npm ci && npm run build`
   - Start command: `npm run start`
   - Mount a persistent volume for `/app/data` (or configure Turso `libsql://`), and pass environment variables via the platform's secret manager.
