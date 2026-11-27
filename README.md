# VayuGuard — Urban Air Quality & Winter Smog Assistant

> **Chosen Vertical:** `[Challenge 6] Urban Air Quality Assistant`  
> Built for **#BuildwithAI / Hack2skill** — combining deterministic environmental health science, AccuWeather-parity meteorology, RainViewer & Open-Meteo multi-layer radar, interactive smog-dispersion mapping, Google/Demo session persistence via SQLite/LibSQL, and structured **Gemini (`gemini-3.1-flash-lite` + resilient cascade)** planning to protect households from winter thermal inversions and indoor/outdoor PM2.5 exposure.

---

## 1. Problem Statement & Real-World Context

Urban winter smog crises are not just high outdoor AQI numbers—they are **meteorological traps coupled with indoor exposure amplification**:

1. **Winter Thermal Inversions:** Cold, dense surface air becomes capped beneath a warmer atmospheric layer (`low` boundary layer height + calm winds). Emissions from tailpipes, diesel generators, solid-fuel/biomass heating, and domestic cooking accumulate near breathing height during overnight and early-morning hours, creating acute PM2.5 and NO2 spikes even when daily averages look moderate.
2. **Indoor/Outdoor PM2.5 Coupling:** Outdoor fine particulate matter (PM2.5) infiltrates homes through windows and building gaps (typically 40%–75% infiltration depending on sealing), while indoor sources—cooking without exhaust hoods, incense, candles, and unvented stoves—can push indoor PM2.5 *higher* than outdoor levels.
3. **Unequal Household Vulnerability:** A single city-wide AQI number hides huge dose differences across a family. Infants/children, pregnant individuals, older adults, people with asthma/COPD, and outdoor workers inhale dramatically different effective burdens depending on minute ventilation (`L/min`), schedule timing, filtration, and respiratory protection.
4. **Actionability Gap:** Generic "stay indoors" alerts fail to answer practical daily questions: *When is the cleanest window to cross-ventilate? Will rain wash out particulates over the next 2 hours? How much PM2.5 dose does a DIY Corsi-Rosenthal box or N95 mask actually avoid for my asthmatic parent? Which commute or stove switch cuts both family inhalation and neighborhood emissions?*

**VayuGuard** closes this gap with a two-route **Atmospheric Civic Command** experience—an interactive **Landing & Exposure Lab (`/`)** paired with a full **Command Workspace (`/dashboard`)** grounded in peer-reviewed environmental science, AccuWeather-parity meteorology & radar, keyboard-first `⌘K` navigation, and inspectable Gemini structured generation.

---

## 2. Approach, Architecture & Scientific Logic

### Core Design Principle: Deterministic Science + Grounded GenAI
Large language models should **personalize, explain, and synthesize**—not invent toxicological numbers. VayuGuard strictly separates:
- **Deterministic Environmental & Comfort Engine (`src/domain/**`):** Computes all AQI sub-indices, WHO exceedance ratios, thermal inversion risk scores, ventilation windows, EPA inhaled doses, indoor/outdoor infiltration estimates, DEFRA/EPA emission reductions, Berkeley Earth cigarette-equivalent heuristics, and atmospheric comfort meteorology (`weather-comfort.ts`) using pure, unit-tested TypeScript formulas.
- **Grounded GenAI Layer (`src/lib/services/gemini.ts`):** Sends the pre-computed telemetry (including live weather conditions, comfort metrics, and health outlook digest), household profile, and inversion physics to `@google/genai` (`gemini-3.1-flash-lite`, with automatic failover across `gemini-3.5-flash-lite` and `gemini-3.6-flash` on transient `503`/`404`/`429` responses) with strict JSON Schema enforcement (`z.toJSONSchema()` + post-parse `Zod` validation), while capturing real **Prompt Telemetry** (`model`, `aiMode`, `latencyMs`, `systemPromptPreview`, `contextDigest`, `schemaEnforced`).

### Scientific Standards & Equations Used

| Domain | Standard / Reference | Implementation Details |
| :--- | :--- | :--- |
| **Health Benchmarks** | **WHO 2021 Global Air Quality Guidelines** | PM2.5: `15 µg/m³` (24h) / `5 µg/m³` (annual); PM10: `45 µg/m³` (24h) / `15 µg/m³` (annual); NO2: `25 µg/m³` (24h) / `10 µg/m³` (annual); SO2: `40 µg/m³` (24h); CO: `4 mg/m³` (24h); O3: `100 µg/m³` (8h). |
| **US AQI** | **US EPA May 2024 Revised PM2.5 Breakpoints** | Piecewise linear interpolation (`0.0–9.0` Good `0–50`, `9.1–35.4` Moderate `51–100`, `35.5–55.4` USG `101–150`, `55.5–125.4` Unhealthy `151–200`, `125.5–225.4` Very Unhealthy `201–300`, `225.5–325.4` & `325.5–500.4` Hazardous `301–500`), plus standard EPA breakpoints for PM10, NO2, O3, SO2, and CO. |
| **India NAQI** | **India CPCB National Air Quality Index** | Sub-index breakpoints across 6 categories (*Good*, *Satisfactory*, *Moderately Polluted*, *Poor*, *Very Poor*, *Severe*), e.g. PM2.5 `0–30 / 31–60 / 61–90 / 91–120 / 121–250 / >250 µg/m³`. |
| **Meteorological Comfort** | **Alduchov–Eskridge Magnus, Espy LCL & Solar Irradiance** | Outdoor Dew Point (`Td`), RealFeel Shade (daytime solar load offset), Indoor Humidity @ `21°C` (`Dry` / `Ideal` / `Humid` via saturation vapor pressure equilibrium), Cloud Ceiling (`125 × (T - Td)` m when low+mid cloud cover `>= 20%`, else `Unlimited`), 3-hour MSL barometric pressure tendency (`rising` / `steady` / `falling`), and 0–10 Solar Brightness Index. |
| **8 Health & Activity Indices** | **Deterministic Multi-Factor Risk Scoring (`0–100`)** | Derives 8 live outlook cards (`Asthma & Airway`, `Sinus Pressure`, `Dust & Dander`, `Outdoor Running`, `Cycling`, `Driving Visibility`, `Window Airing`, and `Pollen & Allergens` via EU CAMS when in domain) directly from pollutants, dust/AOD, inversion risk, visibility, wind gusts, pressure trend, and dew point. |
| **Inhaled Dose** | **US EPA Exposure Factors Handbook** | `Dose (µg) = C (µg/m³) × VE (m³/min) × t (min)`, using minute ventilation `VE` tiers (`8 L/min` rest, `20 L/min` light activity, `70 L/min` vigorous exertion) and sensitivity dose multipliers (`general: 1.0`, `elderly: 1.1`, `pregnant: 1.15`, `outdoor_worker: 1.2`, `asthma_copd: 1.25`, `infant_child: 1.3`). |
| **Indoor Air & Filtration** | **I/O Infiltration Ratios & Source Additions** | Indoor/Outdoor ratios: `0.75` natural open windows, `0.40` sealed windows, `0.30` central filtered HVAC, `0.15` active HEPA or DIY Corsi-Rosenthal (MERV-13), `0.10` dual HEPA + Corsi-Rosenthal; indoor source additions: incense (`+45 µg/m³`), candles (`+12 µg/m³`), unvented gas cooking (`+35 µg/m³`; `+10` with hood), solid biomass (`+90 µg/m³`; `+45` with hood). |
| **Mask Filtration** | **Assigned Protection Factor Model** | Outdoor filtration efficiency: `0%` (none), `40%` (surgical mask), `95%` (fit-worn N95/KN95 respirator). |
| **Emissions & Co-Benefits** | **DEFRA / US EPA Emission Factors** | Weekly `kg CO2e`, `mg PM2.5`, and `mg NOx` avoided by shifting daily commute (`car_petrol_diesel`, `two_wheeler`, `car_ev`, `public_transit`, `walk_cycle`, `work_from_home`) and cooking fuel (`lpg_gas`/`piped_natural_gas`/`biomass_solid_fuel` → `induction_electric`), scaled to a 100-home neighborhood/RWA projection. |
| **Risk Heuristic** | **Berkeley Earth Cigarette-Equivalent** | `22 µg/m³` 24-hour PM2.5 ≈ `1` cigarette/day equivalent epidemiological mortality risk rule of thumb — **always accompanied by an explicit scientific caveat** noting it compares long-term relative mortality risk rather than chemical toxicity or nicotine equivalence. |

### System Architecture

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ Next.js App Router UI                                                         │
│  • `/` Landing (`src/app/page.tsx` + `LandingExperience.tsx`):                │
│    Frosted Header, Atmospheric Hero + Dispersion Rings + Multi-Metric Preview │
│    (RealFeel, Shade, Wind/Gusts, Dust/BLH, 2h Washout), 4-Card Bento Showcase,│
│    Live City Quick-Check, Exposure Lab Slider, 3-Step Tabs, Google/Demo Auth  │
│  • `/dashboard` Workspace (`src/app/dashboard/page.tsx` + `VayuGuardDashboard`)│
│    Frosted `TopUtilityBar` + `⌘K` `CommandPalette` + Sticky Quick-Jump Pills  │
│    `AirQualityBanner` (3-Ring AQI Gauge, 6 Pollutants/Dust/AOD, Scale Tabs)   │
│    `WeatherTelemetryCard` (8 Primary + 8 Extended Comfort Meteorology Tiles)  │
│    `VentilationChart` (24h Scrubber, Activity Matrix, Hourly Cards & Table)   │
│    `ExtendedForecastPanel` (2h Washout Cast, Day/Night, Sub-Day, 10-Day)      │
│    `AstronomyAndHealthPanel` (Sun/Moon Solar Arc + 8 Health/Activity Cards)   │
│    `InteractiveSmogMap` (MORE MAPS: RainViewer Radar, Clouds, Temp, Plume,    │
│      Wind Vectors, Family Pins + Play/Pause Timeline + Regional Legend)       │
│    `ProfileManager` + `SmogActionPlanPanel` + `ImpactSimulatorPanel` + Chat   │
└───────────────────────────────────────┬───────────────────────────────────────┘
                                        │ Zod-validated JSON APIs (`src/app/api/*`)
┌───────────────────────────────────────▼───────────────────────────────────────┐
│ Application, Provider, Auth & Security Layer (`src/lib/**`, `src/server/**`)  │
│  • Weather (`src/server/providers/weather/`): Google Maps Platform Weather    │
│    (`currentConditions:lookup`, `forecast/hours:lookup`, `forecast/days:lookup`│
│    with non-fatal daily handling) OR zero-key single-call Open-Meteo Forecast │
│    (`minutely_15`, 22 hourly fields, 10-day daily/astronomy) + 15m TTL cache  │
│  • Air Quality (`src/server/providers/air-quality/`): Google Air Quality OR   │
│    single-call Open-Meteo 5d AQ + dust + AOD + EU CAMS pollen + 15m cache     │
│  • Radar (`src/server/providers/radar/` + `/api/maps/radar` +                 │
│    `/api/maps/radar-tile/[frameId]/[z]/[x]/[y]`): RainViewer past frames      │
│    allowlisted via opaque `frameId` (`0 <= z <= 7`, `1x1` PNG fallback) +     │
│    3×3 Open-Meteo regional PM2.5/wind/temp/cloud grid (`Now .. +24h`)         │
│  • Maps Proxy (`/api/maps/config`, `/api/maps/aq-tile/[z]/[x]/[y]`): safe     │
│    `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` check + server-side `UAQI_RED_GREEN` tile│
│  • Auth (`src/server/auth/`, `/api/auth/*`): Google OAuth 2.0 + PKCE (`S256`) │
│    + Demo Family sign-in, HMAC-SHA256 `HttpOnly; SameSite=Lax` cookie         │
│  • GenAI (`gemini.ts`, `plan-service.ts`, `chat-service.ts`): `@google/genai` │
│    with ComfortMet + HealthOutlook digest, Zod schema enforcement & fallback  │
│  • Security (`src/server/security/`, `src/server/http/`): sliding-window rate │
│    limiter (`429` + `Retry-After`), injection sanitizer, secret redaction     │
└───────────────┬───────────────────────────────────────────┬───────────────────┘
                │                                           │
┌───────────────▼────────────────────┐   ┌──────────────────▼───────────────────┐
│ Scientific Domain (`src/domain/**`)│   │ Persistence (`src/db/**`)            │
│  • constants.ts, aqi.ts,           │   │  • Drizzle ORM + @libsql/client      │
│    exposure.ts, emissions.ts,      │   │  • Tables: users, household_profiles,│
│    weather-comfort.ts              │   │    air_quality_snapshots,            │
│  • Pure deterministic calculations │   │    routine_plans, action_logs,       │
│    (zero LLM math hallucinations)  │   │    chat_messages                     │
└────────────────────────────────────┘   └──────────────────────────────────────┘
```

---

## 3. How the Solution Works & Key Features

1. **Interactive Landing & Exposure Teaser (`/`):** Visitors see subtle atmospheric dispersion visuals alongside a live multi-metric preview card (`AQI`, `RealFeel`, `RealFeel Shade`, `Wind / Gust`, `Dust / BLH`, `2h Washout` status, `Inversion`, and `Window`), explore a 4-card Bento feature overview, run an instant **City Quick-Check** across *New Delhi*, *Bengaluru*, *London*, *Salt Lake City*, or any searched city (`US EPA 2024` or `India CPCB NAQI`), test the **Indoor vs. Outdoor Exposure Lab** slider, and sign in via **Google OAuth 2.0 + PKCE** or **Guided Demo Family** (or launch `/dashboard` directly as Guest).
2. **`⌘K` Command Palette & Sticky Quick-Jump Navigation (`/dashboard`):** Press **`Ctrl+K` / `⌘K`** (or click the frosted **`⌘K` Quick Jump** header pill) to open `CommandPalette.tsx`—jump straight to any of the 8 workspace sections, switch cities (*New Delhi*, *Bengaluru*, *London*, *Los Angeles*, *Salt Lake City*, *Beijing*), toggle `US EPA 2024` <-> `India CPCB NAQI`, trigger `Generate Smog Action Plan`, use browser geolocation, or toggle `High-Contrast` / `Simple Senior Mode`. A sticky segmented Quick-Jump pill bar keeps all 8 workspace sections one click away.
3. **AccuWeather-Parity Air Quality, Meteorology, 2h Washout & 10-Day Outlook:**
   - **3-Ring Concentric AQI Gauge & Pollutant/Scale Tabs:** Displays all 6 core pollutants (`PM2.5`, `PM10`, `NO2`, `SO2`, `CO`, `O3`, plus `Dust` and `AOD` when available) with WHO comparisons, expandable health guides, and a 6-tier severity scale tab.
   - **Extended Current Conditions (`WeatherTelemetryCard`):** 8 primary tiles (`Temperature`, `Feels Like`, `Humidity`, `Wind & Compass`, `Pressure` with `↑ Rising / ↔ Steady / ↓ Falling` tendency, `Precipitation`, `Boundary Layer`, `UV Index`) plus extended tiles (`RealFeel Shade`, `Wind Gusts`, `Dew Point`, `Indoor Comfort @ 21°C`, `Cloud Cover`, `Visibility`, `Cloud Ceiling`, `Solar Brightness /10`).
   - **Multi-Horizon Forecast (`ExtendedForecastPanel`):** Next-2h 15-minute precipitation washout cast, **Today Daytime vs. Tonight Split**, **Morning / Afternoon / Evening / Overnight** sub-day cards, and an expandable **10-Day Forecast Accordion** pairing temperature/RealFeel bars with Days 1–5 peak AQ badges (explicitly labeled `AQ >5d N/A` for Days 6–10).
   - **Sun & Moon Astronomy + 8 Health & Activity Indices (`AstronomyAndHealthPanel`):** Interactive SVG solar arc, sunrise/sunset, daylight vs. sunshine duration, moonrise/moonset, lunar phase/illumination %, and 8 clickable risk/suitability cards (`Asthma & Airway`, `Sinus Pressure`, `Dust & Dander`, `Outdoor Running`, `Cycling`, `Driving Visibility`, `Window Airing`, `Pollen & Allergens`) with multi-day outlook bars.
4. **Multi-Layer Interactive Smog & Precipitation Radar (`InteractiveSmogMap`):** Combines `MORE MAPS` layer pills (**`PM2.5 Plume`**, **`Wind Vectors`**, **`Precipitation Radar`**, **`Clouds`**, **`Temperature`**, **`Family Pins`**) with a separated **Play/Pause Timeline Scrubber** (`Past Radar (-2h .. Now)` via RainViewer tile proxy `/api/maps/radar-tile/[frameId]/[z]/[x]/[y]` OR `Regional Forecast (Now .. +24h)` across a 3×3 Open-Meteo `±0.35°` grid), a discrete Legend Footer, and click-anywhere coordinate sampling—both in Google Maps JS mode (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) and the zero-key SVG Geo Explorer.
5. **Household Profiling, Structured Gemini Plans, Impact Simulator & Grounded Copilot:** Families configure home ventilation, purifiers, stoves, commutes, and member vulnerability groups in SQLite/LibSQL; generate Zod-enforced `Gemini` plans with **Mark Done & Log Impact**, **Test in Simulator**, and the **Inspect GenAI Prompt & Grounding** telemetry drawer; test 3 one-click scenarios in the **Direct Impact Simulator**; and ask grounded questions in **VayuGuard GenAI Assistant**.

---

## 4. Security, Privacy & Accessibility

- **HTTP Security Headers (`next.config.ts`):** `Content-Security-Policy` (allowing `https://maps.googleapis.com` and `https://maps.gstatic.com` while enforcing `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, and `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- **SSRF-Proof Tile Proxies (`/api/maps/aq-tile` & `/api/maps/radar-tile/[frameId]/[z]/[x]/[y]`):** RainViewer radar tiles are resolved strictly via opaque `frameId` keys registered from server-validated `https://api.rainviewer.com/public/weather-maps.json` responses matching `https://tilecache.rainviewer.com` and `/v2/radar/...` with `0 <= z <= 7` and bounds-checked `(x, y)` tile coordinates—never trusting client-supplied URLs.
- **Signed Sessions & OAuth 2.0 + PKCE (`src/server/auth/`):** `vayuguard_session` uses HMAC-SHA256 `HttpOnly; SameSite=Lax; Path=/` cookies verified with constant-time `crypto.timingSafeEqual`; Google OAuth uses RFC 7636 PKCE (`S256`), HMAC-signed CSRF `state` cookies, and local-path redirect sanitization (`sanitizeRedirectPath`).
- **Input Validation, Rate Limiting & Secret Isolation:** All API payloads are validated with strict `zod` schemas (`src/types/contracts.ts`) and a 256 KB body limit; AI routes enforce a sliding-window per-IP rate limiter (`429` + `Retry-After`) and prompt-injection delimiting/sanitization; `src/config/env.ts` & `src/config/server.config.ts` throw if imported on the client; `GOOGLE_MAPS_API_KEY` stays strictly server-side; `.env*` (except `.env.example`) and `*.db` files are gitignored and audited by `scripts/check-repo.mjs`.
- **WCAG 2.1 AA Accessibility:** Skip-to-main link, single `<h1>` per route, semantic landmarks, `:focus-visible` outlines, color + icon + text status pairing (never color-alone), `tabIndex={0}` + `role="region"` on scrollable containers, `aria-live="polite"` updates, `@media (prefers-reduced-motion: reduce)` motion disabling, SVG charts paired with HTML tables, persisted **High-Contrast Mode** (WCAG AAA monochrome) & **Simple Senior Mode** (`1.125rem` font + `48px+` touch targets) across `/` and `/dashboard`, and automated `@axe-core/playwright` (`AxeBuilder`) verification asserting 0 serious/critical violations across all 3 workspace themes.

---

## 5. Documented Assumptions & Limitations

1. **Steady-State Box Model & Indoor Humidity Estimate:** Indoor PM2.5 uses representative I/O infiltration multipliers (`0.75` open, `0.40` sealed, `0.15` HEPA/Corsi-Rosenthal, `0.10` dual filtration) plus additive indoor source burdens, and indoor relative humidity is estimated assuming equilibration to `21°C` at conserved outdoor water vapor pressure—not a multi-zone CFD airflow solver.
2. **RainViewer Public-Tier Radar Boundary:** RainViewer's public `weather-maps.json` feed provides **past ~2-hour precipitation radar frames only** (public nowcast/IR feeds were discontinued Jan 2026) up to zoom level `7` (`maxZoom: 7`). Forecast layer playback (`Now .. +24h`) therefore animates Open-Meteo's regional 3×3 (`±0.35°`) atmospheric grid rather than fabricating future radar echoes.
3. **Air Quality Forecast Horizon (`Days 1–5` vs. `Days 6–10`):** Open-Meteo's global CAMS air quality feed extends 5 days ahead; accordingly, Days 1–5 in the 10-day accordion display peak AQ/PM2.5 badges while Days 6–10 explicitly label `AQ >5d N/A` without extrapolating chemistry beyond provider data.
4. **European-Only CAMS Pollen Coverage:** Open-Meteo's pollen species concentrations (`Alder`, `Birch`, `Grass`, `Mugwort`, `Olive`, `Ragweed`) cover the European CAMS domain (`30°N–72°N, 25°W–45°E`) only. Outside Europe, the Pollen card honestly displays `available: false` with an explicit note advising users to monitor Dust & Dander and PM10.
5. **Mask Efficiency & Cigarette-Equivalent Heuristic:** N95/KN95 `95%` reduction assumes a proper facial seal; Berkeley Earth's `22 µg/m³` PM2.5 ≈ 1 cigarette/day comparison is strictly an epidemiological long-term mortality risk heuristic, **not** chemical or nicotine equivalence.
6. **Zero-Key Upstream Fallbacks & Medical Disclaimer:** When `GOOGLE_MAPS_API_KEY`, `GEMINI_API_KEY`, or `GOOGLE_CLIENT_ID` are omitted, VayuGuard operates cleanly using Open-Meteo, RainViewer, Demo Family SQLite auth, and labeled `deterministic-fallback` engines. VayuGuard provides environmental decision support, **not** clinical medical advice.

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
cp .env.example .env.local   # Optional: app runs zero-key with Open-Meteo + RainViewer + Demo Auth + deterministic fallbacks
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the Landing Page (`/`), or navigate directly to [http://localhost:3000/dashboard](http://localhost:3000/dashboard).

### Environment Variables (`.env.example`)

| Variable | Required? | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | *(unset)* | Enables live `@google/genai` structured plans & chat (`gemini-live`); falls back to deterministic domain engine when unset. |
| `GEMINI_MODEL` | Optional | `gemini-3.1-flash-lite` | Primary Gemini model ID used by `@google/genai` (cascades to `gemini-3.5-flash-lite` / `gemini-3.6-flash` on transient unavailability). |
| `GOOGLE_MAPS_API_KEY` | Optional | *(unset)* | Server-only key enabling Google Maps Geocoding, Google Air Quality API, Google Air Quality heatmap tile proxy (`/api/maps/aq-tile`), and Google Weather API (`weather.googleapis.com/v1`); falls back to Open-Meteo when unset. |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Optional | *(unset)* | Browser referrer-restricted Google Maps JavaScript API key enabling interactive Google Maps UI in `/dashboard`; falls back to zero-key Geo Explorer when unset. |
| `GOOGLE_CLIENT_ID` | Optional | *(unset)* | Google OAuth 2.0 Web Client ID for live **Continue with Google** (Authorization Code + PKCE). |
| `GOOGLE_CLIENT_SECRET` | Optional | *(unset)* | Google OAuth 2.0 Web Client Secret (server-only). |
| `AUTH_SECRET` | Optional | *(ephemeral CSPRNG)* | Recommended 32+ byte secret for HMAC-SHA256 `vayuguard_session` cookies across restarts/instances. |
| `DATABASE_URL` | Optional | `file:./data/vayuguard.db` | LibSQL / SQLite connection string (auto-creates local directory; resolves `file:/tmp/vayuguard.db` when `VERCEL=1`). |
| `DATABASE_AUTH_TOKEN` | Optional | *(unset)* | Auth token for remote Turso / LibSQL deployments. |

---

## 7. Testing, Verification & Repository Constraints

| Command | Purpose |
| :--- | :--- |
| `npm run typecheck` | Strict TypeScript verification (`tsc --noEmit`, `strict: true`, `noUncheckedIndexedAccess: true`) |
| `npm run lint` | ESLint (`eslint-config-next/core-web-vitals` + `typescript`) |
| `npm run test:unit` | Vitest unit & API integration tests (domain formulas, AQI breakpoints, weather-comfort math, weather/radar providers, auth/session crypto, Gemini security, `:memory:` SQLite routes) |
| `npm run build` | Production Next.js build |
| `npm run test:e2e` | Playwright end-to-end tests (`tests/e2e/vayuguard.spec.ts`) across `/` and `/dashboard` + `@axe-core/playwright` WCAG 2.1 AA audits against production server (`127.0.0.1:3099`) |
| `npm run check:repo` | Enforces single `main` branch, `< 10 MB` tracked/non-ignored repo size, and zero tracked `.env`/`.db` files |
| `npm run test:all` | Runs the complete verification chain (`typecheck && lint && test:unit && build && test:e2e && check:repo`) |

> **Repository Constraints:** Single git branch (`main`) and tracked/non-ignored repository footprint strictly `< 10 MB` (no heavy WebGL/Three.js packages).

---

## 8. Deployment Guide

VayuGuard can be deployed directly to **Vercel**, **Render**, or **Google Cloud Run**:

1. **Vercel (with Turso LibSQL recommended for persistent production DB):**
   - Set `DATABASE_URL` (`libsql://your-db.turso.io`), `DATABASE_AUTH_TOKEN`, `AUTH_SECRET`, and `GEMINI_API_KEY` (plus optional `GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`).
   - Note: If `DATABASE_URL` uses a local `file:./...` path under `VERCEL=1`, `src/db/client.ts` automatically redirects to `file:/tmp/vayuguard.db` to avoid read-only filesystem errors (ephemeral per serverless instance).
2. **Render / Cloud Run (Node.js Container or Web Service):**
   - Build command: `npm ci && npm run build`
   - Start command: `npm run start`
   - Mount a persistent volume for `/app/data` (or configure Turso `libsql://`), authorize `<origin>/api/auth/google/callback` in Google Cloud Console if enabling Google OAuth, and set secrets via the platform's secret manager.
