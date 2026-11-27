# VayuGuard — Demo Video Walkthrough Script (< 4 Minutes)

> **Target Runtime:** `3:45` (strictly under Hack2skill's 4-minute limit)  
> **Vertical:** `[Challenge 6] Urban Air Quality Assistant`  
> **Recording Resolution:** `1920×1080` (browser zoom `100%`, clean desktop, no `.env` files visible on screen)

---

## Pre-Recording Checklist

1. Verify `GET /api/health` returns `{ ok: true, database: true }` (`aiConfigured: true` if recording with a live `GEMINI_API_KEY`, or note the deterministic fallback badge if recording zero-key).
2. Start a clean production or dev server: `npm run build && npm run start` (or `npm run dev`) on `http://localhost:3000`.
3. Clear any test logs from previous dry runs so the Community Impact Tracker reflects clean seeded baseline data.
4. Keep browser DevTools closed unless showing network/accessibility cleanly; keep focus visible for keyboard demonstrations.

---

## Timestamped Walkthrough Script

### 0:00 – 0:35 | Landing Page (`/`): Atmospheric Hero, Bento Showcase, Quick-Check & Exposure Lab
- **On Screen:** Open VayuGuard Landing Page (`http://localhost:3000`). Highlight the frosted header, subtle dispersion-ring hero, the dark **Live Atmospheric Preview** card (`AQI`, `RealFeel`, `Shade`, `Wind / Gust`, `Dust / BLH`, `2h Washout`), and the 4-pillar **Bento Feature Showcase**.
- **Actions:**
  1. In **Live City Smog & Weather Quick-Check**, click **`London`** and toggle **`India CPCB NAQI`** <-> **`US EPA 2024`**, then return to **`New Delhi`**.
  2. In **Interactive Indoor vs. Outdoor Exposure Lab**, slide **Ambient Outdoor PM2.5** to `220 µg/m³` and switch from **`Open Windows`** to **`HEPA + N95/KN95`** to show real-time EPA inhaled-dose reduction.
  3. Click **`STEP 02`** and **`STEP 03`** in **3-Step Atmospheric Civic Architecture**.
- **Narration:**
  > "Winter smog isn't just an outdoor AQI number—thermal inversions trap polluted cold air at breathing height while indoor infiltration and cooking amplify exposure at home. Meet **VayuGuard** for Challenge 6. Right on the landing page, families inspect live AQI, RealFeel vs. Shade, 2-hour washout risk, and test how HEPA filtration and N95 masks cut inhaled PM2.5 dose using EPA exposure math."

### 0:35 – 1:00 | Google Sign-In / Demo Family Onboarding -> `/dashboard`
- **Actions:**
  1. Click **`Continue with Google / Demo`**, click **`Continue with Google`** to explain OAuth 2.0 + PKCE (or show local setup guidance), then enter a family name (e.g., `Sharma Family`) and click **`Sign in as Demo Family`**.
  2. Land automatically on **`/dashboard`** with the **`Demo Family`** session badge and **`Sign Out`** button in the frosted top bar.
- **Narration:**
  > "VayuGuard supports Google OAuth 2.0 with PKCE when configured, plus a one-click Demo Family session backed by SQLite and HMAC-signed `HttpOnly` cookies—taking us straight into the live command workspace."

### 1:00 – 1:55 | `/dashboard`: `⌘K` Command Palette, 3-Ring AQI Gauge, Extended Meteorology, 10-Day & Health Matrix
- **Actions:**
  1. Press **`Ctrl+K` / `⌘K`** (or click **`Quick Jump ⌘K`**) to open the **Command Palette** (`role="dialog"`), filter **`London`** or jump to **`2h Washout, Day/Night & 10-Day Forecast`**, then point out the **sticky Quick-Jump Segmented Pills** bar.
  2. In **`#aq-banner-section`**, highlight the **3-Ring Concentric Dotted Circular AQI Gauge**, switch between **`Current Pollutants`** (`PM2.5`, `PM10`, `NO2`, `SO2`, `CO`, `O3`, `Dust`, `AOD`) and **`Air Quality Scale`**, and review **Atmospheric & Weather Conditions** (`RealFeel Shade`, `Wind Gusts`, `Dew Point`, `Indoor Comfort @ 21°C`, `Pressure` tendency, `Cloud Ceiling`, `Solar Brightness`).
  3. In **Multi-Horizon Weather & Smog Forecast**, scan the **Next-2h Washout Cast**, **Daytime vs. Tonight**, **Morning / Afternoon / Evening / Overnight**, and expand a day in the **10-Day Forecast Accordion** (pointing out Days 1–5 AQ badges and honest `AQ >5d N/A` for Days 6–10).
  4. In **Sun & Moon Astronomy + Health & Activity Outlook**, show the **Solar Arc** and click **`Asthma & Airway`** or **`Pollen & Allergens`** (showing EU-only CAMS disclosure outside Europe) + the **24-Hour Scrubber** & **Hourly Data Table**.
- **Narration:**
  > "Inside `/dashboard`, our `⌘K` Command Palette and sticky section pills navigate eight live modules effortlessly: a 3-ring AQI gauge and 6-pollutant inspector, RealFeel Shade and indoor comfort math, 2-hour washout and 10-day forecasts, solar astronomy, and eight deterministic health and activity indices."

### 1:55 – 2:35 | Multi-Layer Radar & Geo Explorer (`MORE MAPS` + Play/Pause Timeline)
- **Actions:**
  1. Jump to **Interactive Smog & Wind-Plume Geo Explorer** (`#radar-map-section`).
  2. Toggle **`Precipitation Radar`**, **`Clouds`**, and **`Temperature`** alongside **`PM2.5 Plume`** and **`Wind Vectors`**, press **`Play`** on the **Timeline Scrubber** (`Past Radar (-2h .. Now)` via RainViewer tile proxy or `Regional Forecast (Now .. +24h)` across the 3×3 Open-Meteo grid), and click coordinates directly on the map to sample live conditions.
- **Narration:**
  > "Our multi-layer radar overlays RainViewer past precipitation radar tiles, Open-Meteo cloud cover, surface temperature, wind vectors, and PM2.5 plumes with a Play/Pause timeline scrubber and click-anywhere coordinate sampling—both on Google Maps and our zero-key SVG Geo Explorer."

### 2:35 – 3:15 | Family Profile, Gemini Action Plan, Direct Impact Simulator & SQLite Persistence
- **Actions:**
  1. In **Family & Community Household Profiles**, note the active household members and sensitivity groups (`Infant / Child`, `Asthma / COPD`).
  2. Click **`Generate Smog Action Plan`**, click **`Mark Done & Log Impact`** on a step in **`Low-Emission Daily Routine`**, inspect **`Indoor Air Quality Hacks`** & **`Community / RWA Advisory`**, and expand **`Inspect GenAI Prompt & Grounding`** (`gemini-3.1-flash-lite`, `schemaEnforced`, `contextDigest`).
  3. In **Interactive Direct Impact Simulator & Community Tracker**, click **`Clean Commute + Induction`**, verify live updates to **Indoor PM2.5**, **Dose Avoided**, **Cigarette Equiv.** (citing the Berkeley Earth caveat), and **100-Home Scale**, click **`Log This Choice to Tracker`**, and **reload (`F5`)** to prove SQLite persistence.
- **Narration:**
  > "All exposure and emissions math runs deterministically before calling **Gemini (`gemini-3.1-flash-lite`)** with strict Zod schema enforcement. Families can test HEPA, Corsi-Rosenthal, or clean-commute scenarios, log choices to SQLite, and watch them persist across reloads."

### 3:15 – 3:45 | Grounded GenAI Chat Copilot, Accessibility Modes & Wrap-Up
- **Actions:**
  1. In **VayuGuard GenAI Assistant**, ask *"When is the safest 2-hour window to open windows today?"* and click **`Ask VayuGuard`**. Show **`Grounded metrics:`** and the **`Telemetry`** drawer.
  2. Toggle **`High-Contrast`** (WCAG AAA monochrome) and **`Simple Senior Mode`** (larger text & 48px+ targets) in the top bar, then wrap up.
- **Narration:**
  > "Finally, our grounded chat copilot answers household questions with cited telemetry, while persisted **High-Contrast** and **Simple Senior** modes—verified with automated `axe-core` WCAG 2.1 AA audits across all workspace themes—keep critical smog protection accessible to everyone. Thanks for watching!"

---

## LinkedIn Submission Post Template

```text
Smog alerts shouldn't just tell families the air is bad—they should show the exact hours to ventilate, the indoor PM2.5 dose saved for vulnerable loved ones, and the neighborhood emissions avoided.

For #BuildwithAI #PromptWarsVirtual (#Challenge6: Urban Air Quality Assistant), I built VayuGuard:
- Interactive Landing & Exposure Lab (`/`) + Google OAuth 2.0 / Demo Family Sign-In -> `/dashboard` Command Workspace with ⌘K Command Palette
- AccuWeather-parity RealFeel, Shade, 2h Washout Cast, Day/Night split, 10-Day Forecast, Sun/Moon Solar Arc & 8 Health/Activity Risk Indices
- Multi-Layer Radar (`RainViewer` precipitation tiles, Open-Meteo Clouds, Temperature, Wind Vectors & PM2.5 Plume) + Play/Pause Timeline
- Deterministic EPA inhaled-dose & DEFRA/EPA emission math separated from Gemini structured JSON (`gemini-3.1-flash-lite`) with inspectable Prompt Telemetry & SQLite Community Tracker
- WCAG 2.1 AA accessible with persisted High-Contrast & Simple Senior modes verified via axe-core & Playwright

Demo walkthrough & source code attached! Feedback welcome 👇

@googlefordevelopers @hack2skill #BuildwithAI #PromptWarsVirtual #Challenge6 #GeminiAPI #AirQuality #CleanAir #NextJS
```
