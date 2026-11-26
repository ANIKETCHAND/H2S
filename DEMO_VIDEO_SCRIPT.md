# VayuGuard — Demo Video Walkthrough Script (< 4 Minutes)

> **Target Runtime:** `3:35` (strictly under Hack2skill's 4-minute limit)  
> **Vertical:** `[Challenge 6] Urban Air Quality Assistant`  
> **Recording Resolution:** `1920×1080` (browser zoom `100%`, clean desktop, no `.env` files visible on screen)

---

## Pre-Recording Checklist

1. Verify `GET /api/health` returns `{ ok: true, database: true }` (`aiConfigured: true` if recording with a live `GEMINI_API_KEY`, or confirm deterministic fallback badge if recording offline).
2. Start clean production or dev server: `npm run build && npm run start` (or `npm run dev`) on `http://localhost:3000`.
3. Clear any test logs from previous dry runs so the Community Impact Tracker reflects clean seeded baseline data.
4. Keep browser DevTools closed unless showing network/accessibility cleanly; keep focus visible for keyboard demonstrations.

---

## Timestamped Walkthrough Script

### 0:00 – 0:30 | Hook, Problem & Atmospheric Command Overview
- **On Screen:** Open VayuGuard dashboard (`http://localhost:3000`). Show the **Live Smog & Winter Inversion Command Banner** for the seeded **New Delhi** household.
- **Narration:**
  > "Winter smog isn't just an outdoor AQI number—thermal inversions trap cold polluted air near street level overnight, while infiltration and indoor cooking spike PM2.5 inside our homes. Meet **VayuGuard**, an Urban Air Quality Assistant built for Challenge 6 that pairs deterministic exposure science with structured Gemini planning to protect vulnerable households."
- **Highlight:** Point cursor to AQI badge, **WHO 2021 Guideline Exceedance** multiplier, **Winter Inversion Trap Risk** banner, **Best Ventilation Window**, and click **`Show Hourly Data Table`** on the **24-Hour Clean-Air Ventilation Window Chart**.

### 0:30 – 1:15 | Live City Search, Standard Toggle & Invalid City Error Handling
- **Actions:**
  1. Toggle the AQI standard switch between **`India CPCB NAQI`** and **`US EPA 2024`** — show live recalculation of index value and category label.
  2. Type **`Salt Lake City`** (or **`London`**) into the **City Search** input and click **`Check City`**. Wait for live Open-Meteo / Google Air Quality telemetry to load.
  3. Type an invalid city name such as **`AtlantisInvalidCity999`** and click **`Check City`** to demonstrate graceful `404` inline error handling (`role="alert"`), then click the **`New Delhi`** quick chip to return cleanly.
- **Narration:**
  > "Users can inspect any city worldwide and switch instantly between the May 2024 US EPA breakpoints and India's CPCB NAQI scale. VayuGuard fetches live pollutant and boundary-layer meteorology—showing why morning low-mixing layers drive inversion risk and highlighting the afternoon clean-air ventilation window. Invalid queries fail gracefully with accessible inline alerts rather than crashing."

### 1:15 – 1:50 | Creating a Vulnerable Family Profile (Persisted in SQLite/LibSQL)
- **Actions:**
  1. Click **`New Family Profile`** in the **Family & Community Household Profiles** panel.
  2. Create a new household profile (e.g., City: `New Delhi`, Home: `Apartment`, Ventilation: `Natural Windows`, Stove: `LPG Cylinder Gas`, Commute: `Petrol / Diesel Car` `18 km/day`, `Uses Incense`: checked) and click **`Add Family Member`** to add a sensitive member (e.g., `Rohan`, age `6`, `Infant / Child`, or `Asha`, age `71`, `Asthma / COPD`).
  3. Click **`Create Household Profile`** and show it selected as Active.
- **Narration:**
  > "Generic advice treats every resident identically. Here we create a real household profile—tracking stove fuel, exhaust hood usage, daily commute kilometers, incense, and vulnerable family members like infants or seniors with asthma—persisted directly in SQLite via Drizzle ORM and LibSQL."

### 1:50 – 2:35 | Structured Gemini Plan & Inspectable Prompt Telemetry Drawer
- **Actions:**
  1. Click **`Generate Smog Action Plan`**.
  2. Switch through the plan tabs: **`Low-Emission Daily Routine`**, **`Indoor Air Quality Hacks`** (point out DIY Corsi-Rosenthal cost tier & safety note), **`Sustainable Alternatives`** (weekly CO2e & NOx saved), and **`Community / RWA Advisory`** (100-home scaling bulletin).
  3. Expand **`Inspect GenAI Prompt & Grounding`** telemetry panel to display `model`, `aiMode`, `latencyMs`, `schemaEnforced`, `contextDigest`, and `systemPromptPreview`.
- **Narration:**
  > "Notice how VayuGuard avoids LLM math hallucinations: every exposure dose and emission metric is calculated deterministically first, then passed into **Gemini (`gemini-3.1-flash-lite`)** with strict JSON Schema + Zod validation. Expanding the **Inspect GenAI Prompt & Grounding** drawer shows exact model latency, schema enforcement, and the grounded telemetry digest sent to the model."

### 2:35 – 3:10 | Interactive Direct Impact Simulator & Persistent Tracker
- **Actions:**
  1. In the **Direct Impact Simulator**, switch mask protection from `None` → **`N95/KN95`**, toggle on **`Corsi-Rosenthal DIY`** (or **`HEPA Purifier`**), **`Seal Peak Windows`**, and **`Shift Commute to Transit/EV`**.
  2. Point out real-time updates to **Before/After Indoor PM2.5**, **Per-Member µg Dose Avoided**, **Berkeley Earth Cigarette-Equivalent Reduction** (explicitly mentioning the epidemiological risk caveat shown on screen), **kg CO2e saved**, and **100-home projection**.
  3. Click **`Log This Choice to Tracker`**, observe the new record in the Community Log Feed, and **refresh the browser (`F5` / reload)** to prove full database persistence.
- **Narration:**
  > "In the Direct Impact Simulator, families see immediate quantified trade-offs—how sealing windows during inversion hours and running a low-cost Corsi-Rosenthal filter slashes indoor PM2.5 and inhaled micrograms across each family member, alongside Berkeley Earth's cigarette-equivalent risk context. Logging an action updates our neighborhood tracker and persists cleanly across page reloads."

### 3:10 – 3:45 | Live Grounded GenAI Chat, Accessibility Modes & Closing
- **Actions:**
  1. Type a question in **VayuGuard GenAI Assistant**, e.g.: *"What time should my family open windows today and is a surgical mask enough for school drop-off?"* and click **`Ask VayuGuard`**. Show the grounded answer with `Grounded metrics:` digest and clickable follow-up chips.
  2. Toggle **`High-Contrast`** and **`Simple Senior Mode`** in the top utility bar to demonstrate WCAG 2.1 AA inclusive design.
- **Narration:**
  > "Our grounded assistant answers real household questions using live meteorological context—never ungrounded generic text. Finally, built-in **High-Contrast** and **Simple Senior** modes—verified with automated `axe-core` WCAG 2.1 AA audits—ensure critical smog warnings stay readable for every age group. Thanks for watching!"

---

## LinkedIn Submission Post Template

```text
Smog alerts shouldn't just tell families the air is bad—they should show the exact hours to ventilate, the indoor PM2.5 dose saved for vulnerable loved ones, and the neighborhood emissions avoided.

For #BuildwithAI #PromptWarsVirtual (#Challenge6: Urban Air Quality Assistant), I built VayuGuard:
- Live air quality + winter thermal inversion & boundary-layer meteorology (US EPA May 2024 & India CPCB NAQI + WHO 2021 AQGs)
- Deterministic EPA inhaled-dose & DEFRA/EPA emission math separated from Gemini structured JSON outputs (`gemini-3.1-flash-lite`) to eliminate hallucinations
- Inspectable Prompt Telemetry drawer, Interactive Direct Impact Simulator (N95, HEPA, DIY Corsi-Rosenthal, clean commute/stove swaps), & SQLite/LibSQL Community Tracker
- WCAG 2.1 AA accessible with High-Contrast & Simple Senior modes verified via axe-core & Playwright

Demo walkthrough & source code attached! Feedback welcome 👇

@googlefordevelopers @hack2skill #BuildwithAI #PromptWarsVirtual #Challenge6 #GeminiAPI #AirQuality #CleanAir #NextJS
```
