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

### 0:00 – 0:40 | Landing Page (`/`): Hook, Live Quick-Check & Exposure Lab Slider
- **On Screen:** Open VayuGuard Landing Page (`http://localhost:3000`). Show the Atmospheric Civic Hero and the dark **Live Telemetry Preview** card.
- **Actions:**
  1. In **Live City Smog & Weather Quick-Check**, click **`London`** and toggle **`India CPCB NAQI`** <-> **`US EPA 2024`**, then click **`New Delhi`** back on.
  2. In **Interactive Indoor vs. Outdoor Exposure Lab**, slide **Ambient Outdoor PM2.5** to `220 µg/m³` and toggle between **`Open Windows`** and **`HEPA + N95/KN95`** to show real-time inhaled-dose reduction.
  3. Click **`STEP 02`** and **`STEP 03`** in the **3-Step Atmospheric Civic Architecture** tabs.
- **Narration:**
  > "Winter smog isn't just an outdoor AQI number—thermal inversions trap polluted cold air at breathing height while indoor cooking and infiltration amplify exposure inside our homes. Meet **VayuGuard** for Challenge 6. Right on the landing page, families can check live city smog, weather, and boundary-layer inversion risk, and preview how filtration and masks cut inhaled PM2.5 dose using EPA exposure math."

### 0:40 – 1:10 | Google Sign-In / Demo Family Onboarding -> `/dashboard`
- **Actions:**
  1. Click **`Continue with Google / Demo`** (or scroll to **Google Sign-In & Guided Family Onboarding**).
  2. Click **`Continue with Google`** (explain OAuth 2.0 + PKCE when `GOOGLE_CLIENT_ID` is set, or show the transparent setup guidance locally), then enter a family name (e.g., `Sharma Family`) and click **`Sign in as Demo Family`**.
  3. Show the automatic navigation to **`/dashboard`** with the **`Demo Family`** session badge and **`Sign Out`** button in the top bar.
- **Narration:**
  > "VayuGuard supports full Google OAuth 2.0 with PKCE when configured, plus a one-click Demo Family session backed by SQLite and HMAC-signed `HttpOnly` cookies—landing us cleanly inside our live command workspace."

### 1:10 – 1:55 | `/dashboard`: Weather Telemetry, Interactive Map Explorer & 24h Scrubber
- **Actions:**
  1. Highlight the **Live Smog & Winter Inversion Command Banner** (`WHO 2021 Guideline Exceedance`, `Winter Inversion Trap Risk`, `Best Ventilation Window`) and the **Atmospheric & Weather Conditions** strip (`Temperature`, `Feels Like`, `Humidity`, `Wind & Compass`, `Pressure`, `Precipitation`, `Boundary Layer`, `UV Index`, and `Google Weather` / `Open-Meteo Weather` badge).
  2. In **Interactive Smog & Wind-Plume Geo Explorer**, toggle **`PM2.5 Plume`** / **`Wind Vectors`**, click **`Zoom in map`**, click a pin such as **`London`** (or click coordinates on the map) to fetch live weather + AQI, then return to **`New Delhi`** and type an invalid city (`AtlantisInvalidCity999`) in the top search bar to show graceful `404` inline `role="alert"` handling.
  3. Drag the **`Scrub 24h Window`** slider on the **24-Hour Clean-Air Ventilation Window Chart** to update the live **Activity Safety Matrix** (`Windows`, `Walk / Jog`, `Mask Grade`, `BLH & Wind`), and toggle **`Show Hourly Data Table`**.
- **Narration:**
  > "Inside `/dashboard`, VayuGuard fuses live air quality with weather and boundary-layer height. We can toggle smog-plume and wind-vector map layers, sample any coordinates or family pin live, scrub hour-by-hour through the activity safety matrix, and inspect an accessible data table—with graceful inline errors if an invalid city is entered."

### 1:55 – 2:35 | Family Profile, Gemini Smog Action Plan, `"Mark Done"` & Prompt Telemetry
- **Actions:**
  1. Point to the active **New Delhi** household profile (or click **`New Family Profile`** to show home/stove/commute fields and sensitive member tags like `Infant / Child` or `Asthma / COPD`).
  2. Click **`Generate Smog Action Plan`**.
  3. On **`Low-Emission Daily Routine`**, click **`Mark Done & Log Impact`** on the first step to log it directly to SQLite, then switch across **`Indoor Air Quality Hacks`**, **`Sustainable Alternatives`**, and **`Community / RWA Advisory`**.
  4. Expand **`Inspect GenAI Prompt & Grounding`** to show `model` (`gemini-3.1-flash-lite` cascade), `aiMode`, `latencyMs`, `schemaEnforced`, live weather-enriched `contextDigest`, and `systemPromptPreview`.
- **Narration:**
  > "All exposure and emission numbers are calculated deterministically before calling **Gemini (`gemini-3.1-flash-lite`)** with strict Zod JSON schema enforcement—eliminating LLM math hallucinations. Every routine step can be marked done to log real impact in one click, and the Prompt Telemetry drawer lets judges inspect exact model grounding and schema enforcement."

### 2:35 – 3:10 | Direct Impact Simulator Presets & Persistent Community Tracker
- **Actions:**
  1. Scroll to **Interactive Direct Impact Simulator & Community Tracker**.
  2. Click the **`Clean Commute + Induction`** (or **`DIY Corsi-Rosenthal`**) preset chip, then point out real-time updates to **Before/After Indoor PM2.5**, **Per-Member µg Dose Avoided**, **Berkeley Earth Cigarette-Equivalent** (citing the on-screen epidemiological caveat), **CO2e Saved**, and **100-Home Scale**.
  3. Click **`Log This Choice to Tracker`**, observe the new SQLite log row, and **reload the page (`F5`)** to prove both the persistent tracker entry AND the signed-in session survive reload.
- **Narration:**
  > "One-click scenario presets let families test sealing windows, DIY Corsi-Rosenthal cubes, or shifting to transit and induction—updating per-member inhaled micrograms and Berkeley Earth's risk heuristic instantly. Logging an action saves to SQLite and persists cleanly across page reloads."

### 3:10 – 3:45 | Grounded GenAI Chat Copilot, Accessibility Modes & Closing
- **Actions:**
  1. In **VayuGuard GenAI Assistant**, ask *"When is the safest 2-hour window to open windows today?"* (or click a starter chip) and click **`Ask VayuGuard`**. Show auto-scroll, `Grounded metrics:` digest, and the **`Telemetry`** drawer.
  2. Toggle **`High-Contrast`** and **`Simple Senior Mode`** in the top utility bar (both persisted across `/` and `/dashboard`), then wrap up.
- **Narration:**
  > "Finally, our grounded chat copilot answers household questions with cited live metrics, while persisted **High-Contrast** and **Simple Senior** modes—verified with automated `axe-core` WCAG 2.1 AA audits across both routes—keep critical smog guidance accessible for everyone. Thanks for watching!"

---

## LinkedIn Submission Post Template

```text
Smog alerts shouldn't just tell families the air is bad—they should show the exact hours to ventilate, the indoor PM2.5 dose saved for vulnerable loved ones, and the neighborhood emissions avoided.

For #BuildwithAI #PromptWarsVirtual (#Challenge6: Urban Air Quality Assistant), I built VayuGuard:
- Interactive Landing & Exposure Lab (`/`) + Google OAuth 2.0 / Demo Family Sign-In -> `/dashboard` Command Workspace
- Live Google Weather / Open-Meteo atmospheric telemetry + thermal inversion boundary-layer detection + interactive Smog & Wind-Plume Map Explorer
- Deterministic EPA inhaled-dose & DEFRA/EPA emission math separated from Gemini structured JSON outputs (`gemini-3.1-flash-lite`) with inspectable Prompt Telemetry & one-click routine logging
- Direct Impact Simulator presets (N95, HEPA, DIY Corsi-Rosenthal, clean commute/induction) + SQLite/LibSQL Community Tracker
- WCAG 2.1 AA accessible with persisted High-Contrast & Simple Senior modes verified via axe-core & Playwright

Demo walkthrough & source code attached! Feedback welcome 👇

@googlefordevelopers @hack2skill #BuildwithAI #PromptWarsVirtual #Challenge6 #GeminiAPI #AirQuality #CleanAir #NextJS
```
