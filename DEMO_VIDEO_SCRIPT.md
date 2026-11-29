# VayuGuard — Demo Video Walkthrough Script (< 4 Minutes)

> **Target Runtime:** `3:35` (strictly under Hack2skill's 4-minute limit)  
> **Vertical:** `[Challenge 6] Urban Air Quality Assistant`  
> **Live App:** `https://vayuguard-livid.vercel.app`  
> **Recording Resolution:** `1920×1080` (browser zoom `100%`, clean desktop, no `.env` secrets visible on screen)

---

## Pre-Recording Checklist

1. Confirm `GET /api/health` returns `{ ok: true, database: true, aiConfigured: true }`.
2. Open the live Vercel app (`https://vayuguard-livid.vercel.app`) or local `npm run start` (`http://localhost:3000`).
3. Ensure the floating bottom-right **VayuGuard Assistant** corner button starts collapsed so the dashboard layout is unobstructed until the copilot demo segment.
4. Keep focus highlights visible during keyboard / `⌘K` Command Palette demonstrations.

---

## Timestamped Walkthrough Script

### 0:00 – 0:35 | Coastal Landing Hero (`/`) & Demo Family Onboarding
- **On Screen:** Open `https://vayuguard-livid.vercel.app`. Show the sunlit coastal atmospheric hero displaying live New Delhi temperature, US EPA AQI, WHO 24h limit multiplier, thermal inversion status, cleanest airing window, and frosted top utility bar.
- **Actions:**
  1. Click **`Demo Family Sign In`** (or **`Sign In`**) to open the accessible sign-in modal.
  2. Enter a custom family name (`Mehta Household`) and click **`Sign in as Demo Family`** -> automatic redirect to `/dashboard`.
- **Narration:**
  > "Winter smog isn't just an outdoor AQI number—thermal inversions trap particulates at breathing height while indoor infiltration and cooking multiply family exposure. Built for Challenge 6, VayuGuard greets families with live telemetry on a serene coastal One UI interface, persisting household sessions via signed HttpOnly cookies backed by Turso LibSQL."

### 0:35 – 1:40 | `/dashboard`: `⌘K` Command Palette, 3-Ring AQI Gauge, Meteorology, 24h Bezier Chart & 5-Day Forecast
- **Actions:**
  1. Press **`Ctrl+K` / `⌘K`** to open the **Command Palette** (`Quick Jump`) using arrow keys, switch live city to **`London`** (success case) and then **`New Delhi`**, and test an invalid city name in the top search bar (e.g. `AtlantisInvalid999`) to demonstrate the accessible **404 inline error alert**, then dismiss it.
  2. Inspect **`#aq-banner-section`**: highlight the 3-ring concentric AQI gauge, switch **`US EPA 2024`** <-> **`India CPCB NAQI`**, expand **`Health Advisory`** / **`Details`**, and inspect **`Current Pollutants`** (`PM2.5`, `PM10`, `NO2`, `SO2`, `CO`, `O3`, `Dust`, `AOD`) vs **`Air Quality Scale`**.
  3. Scroll through **Atmospheric & Weather Conditions** (`RealFeel Shade`, `Dew Point`, `Indoor Comfort @ 21°C`, `Cloud Ceiling`, `Boundary Layer`, `Solar Brightness`).
  4. In **`#ventilation-section`**, scrub the smooth yellow-to-orange cubic Bezier hourly curve, toggle **`PM2.5 & Inversion`** <-> **`Temp, Wind & Humidity`**, and open **`Show Hourly Cards View`** / **`Show Hourly Data Table`**.
  5. Scan **Multi-Horizon Forecast** (`2h Washout Cast`, `Today Daytime` vs `Tonight`, `Morning/Afternoon/Evening/Overnight`, 5-day weather + peak AQI accordion) and click a tile in **Health & Activity Risk Matrix** (`Asthma & Airway` / `Pollen & Allergens`).
- **Narration:**
  > "Inside `/dashboard`, VayuGuard pairs Open-Meteo and Google Air Quality telemetry with deterministic atmospheric physics: RealFeel Shade, indoor vapor-pressure equilibrium, 2-hour washout probability, a 24-hour Bezier ventilation scrubber, 5-day forecasts matched cleanly to real air-chemistry coverage, and eight daily respiratory and activity indices."

### 1:40 – 2:35 | Household Profiles, Gemini Structured Smog Plan & Prompt Inspector
- **Actions:**
  1. Click **`New Family Profile`** (live data entry on screen), enter `Bengaluru` / member details (`Asthma / COPD`), submit, then switch back to **`New Delhi, India`**.
  2. Click **`Generate Smog Action Plan`** -> inspect live personalized routine steps (`-% PM2.5`), click **`Mark Done & Log Impact`**, switch through **`Indoor Air Quality Hacks`**, **`Sustainable Alternatives`**, and **`Community / RWA Advisory`**.
  3. Expand **`Inspect GenAI Prompt & Grounding`** to display the live input **`contextDigest`**, **System Prompt Preview**, model (`gemini-3.1-flash-lite` / live cascade), `gemini-live` status, and latency.
- **Narration:**
  > "Every dose and emission number is calculated deterministically before calling Gemini with strict Zod JSON Schema enforcement. Opening Inspect GenAI Prompt & Grounding exposes the exact telemetry digest entering the model and the validated structured routine coming out—never hardcoded."

### 2:35 – 3:35 | Impact Simulator, Turso Persistence, Corner `Vayu AI` Copilot & Accessibility
- **Actions:**
  1. In **Direct Impact Simulator**, click **`Clean Commute + Induction`**, toggle switches, note **µg Dose Avoided**, **Cigarette Equiv.** (citing the Berkeley Earth caveat), **kg CO2e Saved**, and click **`Log This Choice to Tracker`**, then reload (`F5`) to confirm **Turso Cloud DB persistence**.
  2. Click the floating bottom-right **VayuGuard coastal cloud mascot** (`Open VayuGuard AI Assistant`) to pop open the corner drawer, type a live question grounded in the currently viewed city (*"Is it safe to ventilate our bedrooms at 2 PM today?"*), click **`Ask VayuGuard`**, highlight **`Grounded metrics:`**, and expand **`Telemetry`** (`model`, `aiMode`, `Digest`).
  3. Press **`Ctrl+K` / `⌘K`** and toggle **`High-Contrast`** (WCAG AAA monochrome) and **`Simple Senior Mode`** (`1.125rem` font + `48px+` targets), then wrap up.
- **Narration:**
  > "Families simulate indoor filtration and commute switches in real time, persist logged savings to Turso Cloud across reloads, and ask grounded follow-up questions in the corner Vayu AI assistant powered by Gemini. Everything is WCAG 2.1 AA audited with High-Contrast and Senior modes built in. Thanks for watching!"

---

## LinkedIn Submission Post Template

```text
Smog alerts shouldn't just tell families the air is bad—they should pinpoint safe airing hours, show exact PM2.5 micrograms avoided for vulnerable loved ones, and track neighborhood emission cuts.

For #BuildwithAI #PromptWarsVirtual (#Challenge6: Urban Air Quality Assistant), I built VayuGuard:
- Pure sunlit coastal One UI hero landing page (/) + Demo Family session auth -> full /dashboard workspace with Cmd+K Quick Jump
- AccuWeather-parity meteorology (RealFeel Shade, 2h Washout, 5-Day Weather & AQ Forecast, Sun/Moon Solar Arc, 8 Health/Activity Risk Indices) + smooth 24h Bezier ventilation window chart
- Deterministic EPA inhaled-dose & DEFRA/EPA emission engine paired cleanly with @google/genai Gemini structured JSON, Prompt Telemetry inspector & a floating corner Vayu AI copilot
- Hosted live on Vercel + Turso Cloud LibSQL, WCAG 2.1 AA verified via axe-core & Playwright

Live URL & walkthrough attached! Feedback welcome 👇

@googlefordevelopers @hack2skill #BuildwithAI #PromptWarsVirtual #Challenge6 #GeminiAPI #AirQuality #CleanAir #NextJS
```
