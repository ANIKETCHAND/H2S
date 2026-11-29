# VayuGuard — Urban Air Quality & Winter Smog Assistant

> **Chosen Vertical:** `[Challenge 6] Urban Air Quality Assistant`  
> **Live Production Deployment:** https://vayuguard-livid.vercel.app  
> Built for **#BuildwithAI / Hack2skill PromptWars Virtual** — combining deterministic environmental health science, AccuWeather-parity meteorology, 24h boundary-layer ventilation timing, Google OAuth 2.0 + Demo Family session persistence via **Turso Cloud LibSQL / SQLite**, and structured **Gemini (`gemini-3.1-flash-lite` + automatic flash cascade)** guidance inside a One UI sunlit coastal frosted-glass interface.

---

## 1. Problem Statement & Real-World Context

Urban winter smog crises are not just static outdoor AQI numbers—they are **meteorological traps coupled with indoor exposure amplification**:

1. **Winter Thermal Inversions:** Cold, dense surface air becomes capped beneath warmer air aloft (`low` boundary layer height + calm winds). Emissions from traffic, generators, solid-fuel heating, and stoves accumulate near breathing height during overnight and early-morning hours, creating acute PM2.5 and NO2 peaks.
2. **Indoor/Outdoor PM2.5 Coupling:** Outdoor PM2.5 infiltrates homes through windows and building gaps (typically 40%–75% infiltration), while unvented gas cooking, incense, candles, and biomass burning can spike indoor concentrations above outdoor levels.
3. **Unequal Household Vulnerability:** Infants/children, pregnant individuals, older adults, people with asthma/COPD, and outdoor workers absorb dramatically different doses due to minute ventilation (`L/min`), schedule timing, and mask/HEPA usage.
4. **Actionability Gap:** Generic "air is poor" warnings rarely tell a household *exact safe ventilation hours*, *next-2h washout rain likelihood*, *real µg dose saved by closing windows + running a Corsi-Rosenthal box or wearing N95*, or *weekly CO2e & particulate savings scaled across neighborhoods*.

**VayuGuard** solves this cleanly across two focused routes:
- **`/` (Sunlit Coastal Hero Entry):** Pure single-viewport One UI coastal landscape presenting live city air quality, WHO 24h limit exceedance, cleanest airing window, guest workspace launch, and Google/Demo modal onboarding.
- **`/dashboard` (Command Workspace + Floating Corner Copilot):** Full environmental, meteorological, household, simulator, community ledger, and floating corner AI Assistant workspace unified on dynamic coastal ocean-teal frosted glass.

---

## 2. Approach, Architecture & Scientific Logic

### Core Design Principle: Deterministic Science + Grounded GenAI
Large language models **personalize, explain, and synthesize**—they never invent toxicological arithmetic. VayuGuard strictly separates:
- **Deterministic Environmental & Comfort Engine (`src/domain/**`):** Computes all US EPA (May 2024) & India CPCB NAQI sub-indices, WHO 2021 exceedance multiples, thermal inversion risk scores, optimal airing windows, EPA inhaled doses, indoor/outdoor infiltration estimates, DEFRA/EPA emission reductions, Berkeley Earth cigarette-equivalent heuristics, and meteorological comfort indices (`weather-comfort.ts`) in pure, unit-tested TypeScript.
- **Grounded GenAI Layer (`src/lib/services/gemini.ts`):** Sends pre-computed live pollutant, weather comfort, health outlook, inversion, and household telemetry to `@google/genai` (`gemini-3.1-flash-lite`, failing over cleanly across `gemini-3.5-flash-lite` and `gemini-3.6-flash` within a bounded timeout budget) using Zod-derived JSON Schema enforcement (`responseJsonSchema`) plus post-parse `Zod` validation, emitting full **Prompt Telemetry** (`model`, `aiMode`, `latencyMs`, `systemPromptPreview`, `contextDigest`, `schemaEnforced`).

### Scientific Standards & Equations Used

| Domain | Standard / Reference | Implementation Details |
| :--- | :--- | :--- |
| **Health Benchmarks** | **WHO 2021 Global Air Quality Guidelines** | PM2.5: `15 µg/m³` (24h) / `5 µg/m³` (annual); PM10: `45 / 15`; NO2: `25 / 10`; SO2: `40`; CO: `4 mg/m³`; O3: `100 µg/m³` (8h). |
| **US AQI** | **US EPA May 2024 Revised PM2.5 Breakpoints** | Piecewise linear interpolation (`0.0–9.0` Good `0–50`, `9.1–35.4` Moderate `51–100`, `35.5–55.4` USG `101–150`, `55.5–125.4` Unhealthy `151–200`, `125.5–225.4` Very Unhealthy `201–300`, `225.5–500.4` Hazardous `301–500`), plus criteria pollutant breakpoints for PM10, NO2, O3, SO2, and CO. |
| **India NAQI** | **India CPCB National Air Quality Index** | Sub-index breakpoints across 6 categories (*Good*, *Satisfactory*, *Moderately Polluted*, *Poor*, *Very Poor*, *Severe*). |
| **Meteorological Comfort** | **Alduchov–Eskridge Magnus, Espy LCL & Solar Irradiance** | Outdoor Dew Point (`Td`), RealFeel Shade, Indoor Humidity @ `21°C` (`Dry` / `Ideal` / `Humid`), Cloud Ceiling (`125 × (T − Td)` m when low+mid cloud ≥ `20%`), 3h pressure tendency (`rising` / `steady` / `falling`), and `0–10` Solar Brightness Index. |
| **8 Health & Activity Indices** | **Deterministic Multi-Factor Risk Scoring (`0–100`)** | Live outlook scores (`Asthma & Airway`, `Sinus Pressure`, `Dust & Dander`, `Outdoor Running`, `Cycling`, `Driving Visibility`, `Window Airing`, and EU CAMS `Pollen & Allergens`). |
| **Inhaled Dose** | **US EPA Exposure Factors Handbook** | `Dose (µg) = C (µg/m³) × VE (m³/min) × t (min)` across rest (`8 L/min`), light (`20 L/min`), and vigorous (`70 L/min`) tiers with sensitivity multipliers (`1.0x`–`1.3x`). |
| **Indoor Air & Filtration** | **I/O Infiltration Ratios & Source Additions** | I/O ratios (`0.75` open windows, `0.40` sealed, `0.30` filtered HVAC, `0.15` HEPA / DIY Corsi-Rosenthal, `0.10` dual filtration) plus cooking, candle, and incense source additions. |
| **Mask Filtration** | **Assigned Protection Factor Model** | `0%` (none), `40%` (surgical), `95%` (fit-worn N95/KN95 respirator). |
| **Emissions & Co-Benefits** | **DEFRA / US EPA Emission Factors** | Weekly `kg CO2e`, `mg PM2.5`, and `mg NOx` saved across commute & cooking swaps, scaled to a 100-home neighborhood/RWA multiplier. |
| **Risk Heuristic** | **Berkeley Earth Cigarette-Equivalent** | `22 µg/m³` 24h PM2.5 ≈ `1` cigarette/day equivalent risk rule of thumb — **always paired with an explicit scientific limitation caveat**. |

### System Architecture

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ Next.js 16 App Router Frontend (One UI Coastal Frosted-Glass System)          │
│  • `/` Landing (`LandingExperience.tsx` + `AtmosphereBackdrop.tsx`):          │
│    Single-viewport sunlit coastal hero with live telemetry, Guest Workspace   │
│    CTA, accessible Sign-In modal (`AuthModal`), High-Contrast & Senior modes   │
│  • `/dashboard` Workspace (`VayuGuardDashboard.tsx`):                         │
│    `TopUtilityBar`, `⌘K` `CommandPalette`, Sticky Quick-Jump Pills            │
│    `AirQualityBanner` (3-Ring AQI Gauge, 6 Pollutants/Dust/AOD, Scale Tabs)   │
│    `WeatherTelemetryCard` (RealFeel, Shade, Gusts, Dew Point, Ceiling, BLH)   │
│    `VentilationChart` (Smooth 24h Bezier Curve, Scrubber, Cards & Table Views)│
│    `ExtendedForecastPanel` (2h Washout, Day/Night, Sub-Day, 10-Day Accordion) │
│    `AstronomyAndHealthPanel` (Sun/Moon Arc + 8 Interactive Risk Cards)        │
│    `ProfileManager` + `SmogActionPlanPanel` + `ImpactSimulatorPanel`          │
│    Corner `VayuGuardAssistantIcon` Launcher + Popover Chat Drawer (`Vayu AI`) │
└───────────────────────────────────────┬───────────────────────────────────────┘
                                        │ Zod-validated JSON APIs (`src/app/api/*`)
┌───────────────────────────────────────▼───────────────────────────────────────┐
│ Application, Bounded-Cache, Auth & Security Layer (`src/lib/**`, `src/server/`)│
│  • Bounded TTL Caches (`BoundedTtlMap` max 250 entries, 15m TTL) + snapshot   │
│    writes strictly on cache miss to keep latency low & Turso storage lean     │
│  • Weather & AQ (`src/server/providers/`): Optional Google Air Quality /      │
│    Google Weather API OR zero-key single-request Open-Meteo APIs              │
│  • Auth (`src/server/auth/`): Google OAuth 2.0 + PKCE (`S256`) + Demo Family  │
│    sign-in backed by HMAC-SHA256 `HttpOnly; SameSite=Lax` signed cookies      │
│  • GenAI (`gemini.ts`, `plan-service.ts`, `chat-service.ts`): `@google/genai` │
│    with prompt-injection delimiting, schema enforcement & deterministic fallback│
│  • Security (`src/server/security/`): Per-IP sliding-window rate limiters     │
│    (AI, mutation & lookup routes), NFKC sanitizer & secret redaction          │
└───────────────┬───────────────────────────────────────────┬───────────────────┘
                │                                           │
┌───────────────▼────────────────────┐   ┌──────────────────▼───────────────────┐
│ Scientific Domain (`src/domain/**`)│   │ Persistence (`src/db/**`)            │
│  • constants.ts, aqi.ts,           │   │  • Drizzle ORM + @libsql/client      │
│    exposure.ts, emissions.ts,      │   │  • Hosted Turso Cloud LibSQL in prod │
│    weather-comfort.ts              │   │    (`TURSO_DATABASE_URL`) + local    │
│  • Pure deterministic calculations │   │    SQLite (`./data/vayuguard.db`)    │
└────────────────────────────────────┘   └──────────────────────────────────────┘
```

---

## 3. How the Solution Works & Key Features

1. **Single-Viewport Sunlit Coastal Entry (`/`):** Visitors immediately view live atmospheric conditions (`AQI`, ambient temperature, `PM2.5` vs WHO 24h limit, thermal inversion tier, cleanest window), sign in via **Google OAuth 2.0 + PKCE** or **Demo Family** in an accessible keyboard-trapped dialog, or enter `/dashboard` directly as Guest.
2. **`⌘K` Command Palette & Quick-Jump Workspace Navigation (`/dashboard`):** Press **`Ctrl+K` / `⌘K`** (or click **`Quick Jump ⌘K`**) to switch preset cities (*New Delhi*, *Bengaluru*, *London*, *Los Angeles*, *Salt Lake City*, *Beijing*), toggle `US EPA 2024` ↔ `India CPCB NAQI`, generate a routine plan, open the corner AI Assistant, trigger geolocation, or toggle accessibility modes.
3. **AccuWeather-Parity Air Quality, Meteorology, 2h Washout & 10-Day Outlook:**
   - **3-Ring Concentric AQI Gauge & Pollutant/Scale Tabs:** Covers `PM2.5`, `PM10`, `NO2`, `SO2`, `CO`, `O3`, `Dust`, and `AOD` with expandable factor guides and severity scale breakdown.
   - **Extended Comfort Meteorology:** RealFeel vs. Shade, Wind Gusts, Dew Point, Indoor Humidity `@ 21°C`, Barometric Pressure tendency (`↑ Rising / ↔ Steady / ↓ Falling`), Cloud Ceiling, Boundary Layer Height, and Solar Brightness.
   - **24-Hour Smooth Bezier Ventilation Curve & Forecast Accordions:** Scrub hourly windows across PM2.5/inversion vs. Temp/Wind/Humidity, expand all 24 hourly cards or an accessible screen-reader table, inspect Next-2h 15-min precipitation washout, Day/Night split, Morning/Afternoon/Evening/Overnight breakdown, and Days 1–10 forecast (`AQ >5d N/A` disclosed beyond Day 5).
   - **Sun & Moon Astronomy + 8 Health & Activity Risk Tiles:** Solar/lunar timings plus click-to-expand risk scores (`Asthma & Airway`, `Sinus Pressure`, `Dust & Dander`, `Outdoor Running`, `Cycling`, `Driving Visibility`, `Window Airing`, `Pollen & Allergens`).
4. **Household Profiles, Gemini Action Plan & Interactive Direct Impact Simulator:** Families configure ventilation, HEPA/Corsi-Rosenthal filters, stove fuels, daily commute, and vulnerable household members persisted in **Turso Cloud / SQLite**; generate structured **Gemini (`gemini-3.1-flash-lite`)** action plans with **Inspect GenAI Prompt & Grounding**, **Mark Done & Log Impact**, and **Test in Simulator**; toggle switches/presets in the **Direct Impact Simulator**; and track cumulative neighborhood CO2e and µg PM2.5 savings.
5. **Floating Corner AI Assistant (`VayuGuard Assistant`):** Accessible from a compact coastal-breeze mascot launcher in the bottom-right corner (`Open VayuGuard AI Assistant`) or sticky **`AI Assistant`** pill, providing grounded live-AQI Q&A backed by `Gemini`, cited metric digests, quick starter questions, validation alerts, and an expandable `Telemetry` drawer.

---

## 4. Security, Efficiency & Accessibility

- **HTTP Security Headers (`next.config.ts`):** `Content-Security-Policy` (`default-src 'self'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `X-DNS-Prefetch-Control: off`, and production `Strict-Transport-Security`.
- **Signed Sessions & OAuth 2.0 + PKCE (`src/server/auth/`):** `vayuguard_session` uses HMAC-SHA256 `HttpOnly; SameSite=Lax; Path=/` cookies verified via `crypto.timingSafeEqual`; Google OAuth enforces RFC 7636 PKCE (`S256`), HMAC-signed CSRF `state` cookies, and local-path redirect validation (`sanitizeRedirectPath`).
- **Validation, Rate Limiting, Sanitization & Efficiency (`src/server/`):** All request payloads enforce a 256 KB max body size and strict Zod contracts; sliding-window per-IP rate limiters guard AI (`chat`, `routines/generate`), mutation (`profiles`, `logs`, `auth/demo`), and lookup (`air-quality`, `impact/simulate`) routes; prompt-injection sanitization normalizes NFKC Unicode and wraps user prompts in `<untrusted_user_input>` delimiters; secrets are redacted from logs/telemetry; bounded `BoundedTtlMap` caches (250 entries, 15m TTL) and cache-hit DB write skipping keep memory & DB I/O minimal.
- **WCAG 2.1 AA Accessibility:** Skip-to-main link, single `<h1>` per route, semantic landmarks, dialog focus trapping & trigger focus restoration on both `AuthModal` and `CommandPalette`, `:focus-visible` outlines, color + icon + text status pairing, keyboard-focusable charts paired with HTML tables, persisted **High-Contrast Mode** (WCAG AAA monochrome) & **Simple Senior Mode** (`1.125rem` font + `48px+` touch targets), `@media (prefers-reduced-motion: reduce)`, and automated `@axe-core/playwright` (`AxeBuilder`) verification with **0 serious/critical violations**.

---

## 5. Documented Assumptions & Limitations

1. **Steady-State Box Model & Indoor Humidity Estimate:** Indoor PM2.5 uses representative I/O infiltration multipliers (`0.75` open, `0.40` sealed, `0.15` HEPA/Corsi-Rosenthal, `0.10` dual filtration) plus additive indoor source burdens, assuming steady-state equilibrium to `21°C` indoors rather than multi-zone CFD airflow simulation.
2. **Air Quality Forecast Horizon (`Days 1–5` vs. `Days 6–10`):** Open-Meteo's CAMS feed spans 5 days; Days 6–10 in the 10-day accordion explicitly show `AQ >5d N/A` instead of fabricating air chemistry beyond provider coverage.
3. **European-Only CAMS Pollen Coverage:** Pollen concentrations cover Europe (`30°N–72°N, 25°W–45°E`) only; outside Europe, Pollen displays `available: false` and advises tracking Dust & Dander and PM10.
4. **Mask Efficiency & Cigarette-Equivalent Heuristic:** N95/KN95 `95%` assumes proper fit/seal; Berkeley Earth's `22 µg/m³` PM2.5 ≈ `1` cigarette/day is strictly an epidemiological relative mortality heuristic, **not** chemical toxicity equivalence.
5. **Resilient Zero-Key Fallbacks & Medical Disclaimer:** Omitting optional keys cleanly activates Open-Meteo live telemetry, Demo Family auth, and labeled `deterministic-fallback` plans/replies. VayuGuard provides environmental decision support, **not** medical diagnosis.

---

## 6. Local Setup & Environment Configuration

### Prerequisites
- **Node.js** `22+`
- **npm** `10+`

```bash
git clone https://github.com/ANIKETCHAND/H2S.git
cd H2S
npm install
cp .env.example .env.local   # Optional: runs zero-key via Open-Meteo + Demo Auth + local SQLite
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for `/` or [http://localhost:3000/dashboard](http://localhost:3000/dashboard).

### Environment Variables (`.env.example`)

| Variable | Required? | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | *(unset)* | Enables live `@google/genai` structured plans & corner assistant replies (`gemini-live`). |
| `GEMINI_MODEL` | Optional | `gemini-3.1-flash-lite` | Primary Gemini model (cascades to `gemini-3.5-flash-lite` / `gemini-3.6-flash`). |
| `GOOGLE_MAPS_API_KEY` | Optional | *(unset)* | Server-only key for Google Geocoding, Air Quality & Weather APIs; falls back to Open-Meteo when unset. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | *(unset)* | Google OAuth 2.0 Web Client credentials (PKCE `S256`). |
| `AUTH_SECRET` | Optional | *(ephemeral CSPRNG)* | Recommended 32+ byte secret for HMAC-SHA256 `vayuguard_session` cookies across instances. |
| `DATABASE_URL` / `TURSO_DATABASE_URL` | Optional | `file:./data/vayuguard.db` | LibSQL/SQLite or Turso URL (`libsql://...`; uses `/tmp/vayuguard.db` on Vercel if local file). |
| `DATABASE_AUTH_TOKEN` / `TURSO_AUTH_TOKEN` | Optional | *(unset)* | Auth token for remote Turso Cloud LibSQL deployments. |

---

## 7. Testing, Verification & Repository Constraints

| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Strict TypeScript verification (`tsc --noEmit`, `strict: true`, `noUncheckedIndexedAccess: true`) |
| `npm run lint` | ESLint (`eslint-config-next/core-web-vitals` + `typescript`) |
| `npm run test:unit` | Vitest unit & integration tests (domain physics, weather-comfort, auth crypto, rate limits, bounded cache, NFKC injection guards, Gemini schemas, `:memory:` SQLite routes) |
| `npm run build` | Production Next.js build |
| `npm run test:e2e` | Playwright end-to-end suite (`tests/e2e/vayuguard.spec.ts`) across `/` and `/dashboard` + `@axe-core/playwright` WCAG 2.1 AA audits at `1440×900` & `390×844` |
| `npm run check:repo` | Enforces single `main` branch, `< 10 MB` repo size, and zero tracked `.env`/`.db` files |
| `npm run test:all` | Runs the complete verification pipeline (`typecheck && lint && test:unit && build && test:e2e && check:repo`) |

> **Repository Constraints:** Strictly one branch (`main`) and tracked/non-ignored size strictly `< 10 MB` (`~2.83 MB`).

---

## 8. Live Deployment Architecture (Vercel + Turso Cloud)

- **Production Web & API Routes:** Hosted on **Vercel** at https://vayuguard-livid.vercel.app (Next.js App Router + serverless route handlers).
- **Persistent Cloud Database:** Connected to **Turso Cloud LibSQL (`vayuguard-db`, Starter)** via `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`, auto-bootstrapping relational schemas (`users`, `household_profiles`, `air_quality_snapshots`, `routine_plans`, `action_logs`, `chat_messages`) across serverless invocations.
- **Google OAuth Redirect URI:** Configured as `<origin>/api/auth/google/callback` dynamically via `x-forwarded-host` / `x-forwarded-proto`.
