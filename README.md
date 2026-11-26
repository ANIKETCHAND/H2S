# VayuGuard — Urban Air Quality & Winter Smog Assistant

> **Chosen Vertical:** `[Challenge 6] Urban Air Quality Assistant`  
> Built for **#BuildwithAI / Hack2skill** — combining deterministic environmental health science, real-time air quality, weather & boundary-layer meteorology, interactive smog-dispersion mapping, Google/Demo session persistence via SQLite/LibSQL, and structured **Gemini (`gemini-3.1-flash-lite` + resilient cascade)** planning to protect households from winter thermal inversions and indoor/outdoor PM2.5 exposure.

---

## 1. Problem Statement & Real-World Context

Urban winter smog crises are not just high outdoor AQI numbers—they are **meteorological traps coupled with indoor exposure amplification**:

1. **Winter Thermal Inversions:** Cold, dense surface air becomes capped beneath a warmer atmospheric layer (`low` boundary layer height + calm winds). Emissions from tailpipes, diesel generators, solid-fuel/biomass heating, and domestic cooking accumulate near breathing height during overnight and early-morning hours, creating acute PM2.5 and NO2 spikes even when daily averages look moderate.
2. **Indoor/Outdoor PM2.5 Coupling:** Outdoor fine particulate matter (PM2.5) infiltrates homes through windows and building gaps (typically 40%–75% infiltration depending on sealing), while indoor sources—cooking without exhaust hoods, incense, candles, and unvented stoves—can push indoor PM2.5 *higher* than outdoor levels.
3. **Unequal Household Vulnerability:** A single city-wide AQI number hides huge dose differences across a family. Infants/children, pregnant individuals, older adults, people with asthma/COPD, and outdoor workers inhale dramatically different effective burdens depending on minute ventilation (`L/min`), schedule timing, filtration, and respiratory protection.
4. **Actionability Gap:** Generic "stay indoors" alerts fail to answer practical daily questions: *When is the cleanest window to cross-ventilate? How much PM2.5 dose does a DIY Corsi-Rosenthal box or N95 mask actually avoid for my asthmatic parent? Which commute or stove switch cuts both family inhalation and neighborhood emissions?*

**VayuGuard** closes this gap with a two-route **Atmospheric Civic Command** experience—an interactive **Landing & Exposure Lab (`/`)** paired with a full **Command Workspace (`/dashboard`)** grounded in peer-reviewed environmental science and inspectable Gemini structured generation.

---

## 2. Approach, Architecture & Scientific Logic

### Core Design Principle: Deterministic Science + Grounded GenAI
Large language models should **personalize, explain, and synthesize**—not invent toxicological numbers. VayuGuard strictly separates:
- **Deterministic Environmental Engine (`src/domain/**`):** Computes all AQI sub-indices, WHO exceedance ratios, thermal inversion risk scores, ventilation windows, EPA inhaled doses, indoor/outdoor infiltration estimates, DEFRA/EPA emission reductions, and Berkeley Earth cigarette-equivalent heuristics using pure, unit-tested TypeScript formulas.
- **Grounded GenAI Layer (`src/lib/services/gemini.ts`):** Sends the pre-computed telemetry (including live weather conditions), household profile, and inversion physics to `@google/genai` (`gemini-3.1-flash-lite`, with automatic failover across `gemini-3.5-flash-lite` and `gemini-3.6-flash` on transient `503`/`404`/`429` responses) with strict JSON Schema enforcement (`z.toJSONSchema()` + post-parse `Zod` validation), while capturing real **Prompt Telemetry** (`model`, `aiMode`, `latencyMs`, `systemPromptPreview`, `contextDigest`, `schemaEnforced`).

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
┌───────────────────────────────────────────────────────────────────────────────┐
│ Next.js App Router UI                                                         │
│  • `/` Landing (`src/app/page.tsx` + `LandingExperience.tsx`):                │
│    Hero Telemetry Preview, Live City Quick-Check, Indoor/Outdoor Exposure Lab │
│    Slider, 3-Step Showcase, Google OAuth / Demo Family Sign-In & Onboarding   │
│  • `/dashboard` Workspace (`src/app/dashboard/page.tsx` + `VayuGuardDashboard`)│
│    Top Utility Bar (Session Pill, City Search, US EPA / India CPCB, Themes)   │
│    Air Quality Banner + Weather Telemetry Card (`WeatherTelemetryCard.tsx`)   │
│    Interactive Google Maps / Zero-Key Geo & Wind-Plume Explorer               │
│    24h Ventilation Chart + Scrubber + Activity Safety Matrix + HTML Table     │
│    Family Profile CRUD + Gemini Plan (`Mark Done`, `Test in Simulator`, Drawer)│
│    Direct Impact Simulator (3 Presets + Switches + SQLite Tracker) + Chat     │
└───────────────────────────────────────┬───────────────────────────────────────┘
                                        │ Zod-validated JSON APIs (`src/app/api/*`)
┌───────────────────────────────────────▼───────────────────────────────────────┐
│ Application, Provider, Auth & Security Layer (`src/lib/**`, `src/server/**`)  │
│  • Weather (`src/server/providers/weather/`): Google Maps Platform Weather    │
│    (`currentConditions:lookup` & `forecast/hours:lookup`) OR zero-key         │
│    Open-Meteo (`temperature_2m`, `apparent_temperature`, `relative_humidity_2m`,│
│    `wind_speed_10m`, `wind_direction_10m`, `surface_pressure`,                │
│    `precipitation_probability`, `uv_index`, `weather_code`, BLH) + 15m cache  │
│  • Air Quality (`src/server/providers/air-quality/`): Google Air Quality OR   │
│    Open-Meteo + 15-min TTL cache + seasonal deterministic fallback            │
│  • Maps Proxy (`/api/maps/config`, `/api/maps/aq-tile/[z]/[x]/[y]`): safe     │
│    `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` check + server-side `UAQI_RED_GREEN` tile│
│  • Auth (`src/server/auth/`, `/api/auth/*`): Google OAuth 2.0 + PKCE (`S256`) │
│    + Demo Family sign-in, HMAC-SHA256 `HttpOnly; SameSite=Lax` cookie         │
│  • GenAI (`gemini.ts`, `plan-service.ts`, `chat-service.ts`): `@google/genai` │
│    with weather-grounded digest, schema enforcement, & deterministic fallback │
│  • Security (`src/server/security/`, `src/server/http/`): sliding-window rate │
│    limiter (`429` + `Retry-After`), injection sanitizer, secret redaction     │
└───────────────┬───────────────────────────────────────────┬───────────────────┘
                │                                           │
┌───────────────▼────────────────────┐   ┌──────────────────▼───────────────────┐
│ Scientific Domain (`src/domain/**`)│   │ Persistence (`src/db/**`)            │
│  • constants.ts, aqi.ts,           │   │  • Drizzle ORM + @libsql/client      │
│    exposure.ts, emissions.ts       │   │  • Tables: users, household_profiles,│
│  • Pure deterministic calculations │   │    air_quality_snapshots,            │
│    (zero LLM math hallucinations)  │   │    routine_plans, action_logs,       │
└────────────────────────────────────┘   │    chat_messages                     │
                                         └──────────────────────────────────────┘
```

---

## 3. How the Solution Works & GenAI Usage

1. **Interactive Landing & Exposure Teaser (`/`):** Visitors immediately see live smog telemetry, run an instant **City Quick-Check** across *New Delhi*, *Bengaluru*, *London*, *Salt Lake City*, or any searched city (`US EPA 2024` or `India CPCB NAQI`), adjust the **Indoor vs. Outdoor Exposure Lab** PM2.5 slider and protection stack (`Open Windows`, `Sealed + Exhaust`, `DIY Corsi-Rosenthal`, `HEPA + N95/KN95`) to preview EPA inhaled-dose reduction, and sign in via **Google OAuth 2.0 + PKCE** or **Guided Demo Family** (or launch `/dashboard` directly as Guest).
2. **Live Air Quality, Weather & Thermal Inversion Telemetry (`/dashboard`):** Retrieves hourly pollutant levels (`PM2.5`, `PM10`, `NO2`, `O3`, `SO2`, `CO`) alongside live **Google Weather** or **Open-Meteo Weather** (`Temperature`, `Feels Like`, `Humidity`, `Wind Speed + Compass`, `Pressure`, `Precipitation %`, `Boundary Layer Height`, `UV Index`, `Condition`) to compute **Inversion Trap Risk** and highlight the optimal **Best Ventilation Window**. Users can scrub across all 24 forecast hours to inspect the live **Activity Safety Matrix** (`Windows`, `Walk / Jog`, `Mask Grade`, `BLH & Wind`) or toggle the accessible HTML data table.
3. **Interactive Google Maps & Wind-Plume Geo Explorer:** Reads `/api/maps/config`. When `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is set, dynamically loads Google Maps JS with interactive coordinate clicking, active & family markers, and server-proxied Google Air Quality `UAQI_RED_GREEN` heatmap tiles (`/api/maps/aq-tile/[z]/[x]/[y]`). When zero-key locally or in CI, renders the custom **VayuGuard Geo Explorer** with zoom controls, overlay layer toggles (`PM2.5 Plume`, `Wind Vectors`, `Family Pins`), clickable station/family pins, and click-anywhere coordinate sampling.
4. **Household Vulnerability Profiling:** Families configure home ventilation, HEPA/Corsi-Rosenthal purifier availability, stove/exhaust setup, daily commute, incense/candle habits, and household members with vulnerability tags (`infant_child`, `elderly`, `asthma_copd`, `pregnant`, `outdoor_worker`, `general`) persisted in SQLite/LibSQL (`household_profiles`).
5. **Structured Gemini Smog Action Plans & One-Click Logging:** Clicking **Generate Smog Action Plan** sends a sanitized, delimited household + live weather + air-quality digest to `gemini-3.1-flash-lite` (cascading to `gemini-3.5-flash-lite` / `gemini-3.6-flash`) with strict `responseMimeType: "application/json"` and `responseJsonSchema` (`GeneratedSmogPlan`). Every Routine Step and IAQ Hack includes **Mark Done & Log Impact** (persisting directly to `/api/logs`) and **Test in Simulator**, alongside the **Inspect GenAI Prompt & Grounding** telemetry drawer (`model`, `aiMode`, `latencyMs`, `schemaEnforced`, `contextDigest`, `systemPromptPreview`).
6. **Interactive "Direct Impact" Simulator & Grounded Smog Copilot:** Three one-click scenario presets (*Peak Inversion Lockdown*, *DIY Corsi-Rosenthal*, *Clean Commute + Induction*) and granular switches recalculate indoor PM2.5, per-member µg dose avoided, cigarette-equivalent reduction, and CO2e saved—persisting committed choices to SQLite (`action_logs`). The **VayuGuard GenAI Assistant** provides auto-scrolling grounded Q&A with cited metric digests and inspectable prompt telemetry.

---

## 4. Security, Privacy & Accessibility

- **HTTP Security Headers (`next.config.ts`):** `Content-Security-Policy` (allowing `https://maps.googleapis.com` and `https://maps.gstatic.com` while enforcing `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, and `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- **Signed Sessions & OAuth 2.0 + PKCE (`src/server/auth/`):** `vayuguard_session` uses HMAC-SHA256 `HttpOnly; SameSite=Lax; Path=/` cookies verified with constant-time `crypto.timingSafeEqual`; Google OAuth uses RFC 7636 PKCE (`S256`), HMAC-signed CSRF `state` cookies, and local-path redirect sanitization (`sanitizeRedirectPath`).
- **Input Validation, Rate Limiting & Secret Isolation:** All API payloads are validated with strict `zod` schemas (`src/types/contracts.ts`) and a 256 KB body limit; AI routes enforce a sliding-window per-IP rate limiter (`429` + `Retry-After`) and prompt-injection delimiting/sanitization; `src/config/env.ts` & `src/config/server.config.ts` throw if imported on the client; `GOOGLE_MAPS_API_KEY` stays strictly server-side (never exposed via `/api/maps/config`); `.env*` (except `.env.example`) and `*.db` files are gitignored and audited by `scripts/check-repo.mjs`.
- **WCAG 2.1 AA Accessibility:** Skip-to-main link, single `<h1>` per route, semantic landmarks, `:focus-visible` outlines, color + icon + text status pairing (never color-alone), `tabIndex={0}` + `role="region"` on scrollable containers, `aria-live="polite"` updates, SVG charts paired with HTML tables, persisted **High-Contrast Mode** & **Simple Senior Mode** across `/` and `/dashboard`, and automated `@axe-core/playwright` (`AxeBuilder`) verification asserting 0 serious/critical violations on both routes and across all 3 workspace themes.

---

## 5. Documented Assumptions & Limitations

1. **Steady-State Box Model for Indoor PM2.5:** Indoor concentration uses representative I/O infiltration multipliers (`0.75` open, `0.40` sealed, `0.15` HEPA/Corsi-Rosenthal, `0.10` dual filtration) plus additive indoor source burdens rather than a multi-zone CFD airflow solver.
2. **Mask Efficiency Assumes Proper Fit:** The `95%` reduction modeled for N95/KN95 respirators reflects rated filtration media performance with an effective facial seal; gaps or facial hair lower real-world protection.
3. **Cigarette-Equivalent Heuristic Caveat:** Berkeley Earth's `22 µg/m³` PM2.5 ≈ 1 cigarette/day equivalence is strictly an epidemiological long-term mortality risk comparison, **not** an equivalence of chemical constituents, addictive substances, or acute respiratory triggers.
4. **Zero-Key Upstream Fallbacks:** When `GOOGLE_MAPS_API_KEY` is omitted, VayuGuard uses live zero-key Open-Meteo Geocoding, Air Quality, and Weather APIs (`15-minute` server TTL cache) and renders the interactive SVG Geo & Wind-Plume Explorer; if offline or rate-limited upstream, it falls back transparently to labeled `deterministic-fallback` seasonal estimates.
5. **GenAI & OAuth Optionality:** If `GEMINI_API_KEY` is unset, `aiMode` switches transparently to `deterministic-fallback`; if `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are unset, **Continue with Google** provides setup guidance and **Demo Family** sign-in creates a real SQLite-backed HMAC-signed session. If `AUTH_SECRET` is unset in production, an ephemeral CSPRNG signing key is generated per server process (configure a stable `AUTH_SECRET` for multi-instance deployments).
6. **Medical Disclaimer:** VayuGuard provides environmental health decision support and exposure estimation, **not** clinical medical advice.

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
cp .env.example .env.local   # Optional: app runs zero-key with Open-Meteo + Demo Auth + deterministic fallbacks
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
| `npm run test:unit` | Vitest unit & API integration tests (domain formulas, AQI breakpoints, weather providers, auth/session crypto, Gemini security, `:memory:` SQLite routes) |
| `npm run build` | Production Next.js build |
| `npm run test:e2e` | Playwright end-to-end tests (`tests/e2e/vayuguard.spec.ts`) across `/` and `/dashboard` + `@axe-core/playwright` WCAG 2.1 AA audits against production server (`127.0.0.1:3099`) |
| `npm run check:repo` | Enforces single `main` branch, `< 10 MB` tracked/non-ignored repo size, and zero tracked `.env`/`.db` files |
| `npm run test:all` | Runs the complete verification chain (`typecheck && lint && test:unit && build && test:e2e && check:repo`) |

> **Repository Constraints:** Single git branch (`main`) and tracked/non-ignored repository footprint strictly `< 10 MB`.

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
