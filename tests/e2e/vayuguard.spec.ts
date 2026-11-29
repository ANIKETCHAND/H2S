import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function waitForTransitions(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const finiteAnimations = document.getAnimations().filter((animation) => {
      const timing = animation.effect?.getComputedTiming();
      return timing?.iterations !== Infinity;
    });
    await Promise.allSettled(finiteAnimations.map((animation) => animation.finished));
  });
}

async function runWcagAudit(page: Page, contextLabel: string): Promise<void> {
  await waitForTransitions(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();

  const seriousOrCritical = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    seriousOrCritical,
    `[${contextLabel}] Expected 0 serious/critical WCAG 2.1 AA violations, found: ${JSON.stringify(
      seriousOrCritical.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => n.html),
      })),
      null,
      2,
    )}`,
  ).toEqual([]);
}

function airQualityCityMatches(url: string, expectedCityLower: string): boolean {
  if (!url.includes("/api/air-quality")) return false;
  try {
    const cityParam = new URL(url).searchParams.get("city");
    return cityParam?.trim().toLowerCase() === expectedCityLower;
  } catch {
    return false;
  }
}

test.describe("VayuGuard Urban Air Quality Assistant E2E & Accessibility", () => {
  test("0. landing page (/): pure coastal atmospheric hero, removed below-the-fold sections, Demo Family modal sign-in persistence, sign out, and WCAG 2.1 AA audit", async ({
    page,
    request,
  }) => {
    const landingRes = await request.get("/");
    expect(landingRes.ok()).toBe(true);
    const headers = landingRes.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      /Defend Your Family From Winter Smog/i,
    );
    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();
    await expect(page.getByText(/AQI \d+/i).first()).toBeVisible();
    await expect(page.getByText(/WHO 24h limit/i)).toHaveCount(0);
    await expect(page.getByText(/Feels like/i)).toHaveCount(0);
    await expect(page.getByText(/Window:/i)).toHaveCount(0);

    // Below-the-fold sections remain removed so landing stays a clean hero page
    await expect(page.locator("#bento-features-heading")).toHaveCount(0);
    await expect(page.locator("#quick-check")).toHaveCount(0);
    await expect(page.locator("#exposure-teaser")).toHaveCount(0);
    await expect(page.locator("#solution-showcase")).toHaveCount(0);
    await expect(page.locator("#onboarding")).toHaveCount(0);

    // Full WCAG 2.1 AA AxeBuilder audit on / Landing Page
    await runWcagAudit(page, "landing-page-default");

    // Removed Google OAuth endpoints return 404 and no Google sign-in button exists
    const googleAuthRes = await request.get("/api/auth/google");
    expect(googleAuthRes.status()).toBe(404);
    const googleCallbackRes = await request.get("/api/auth/google/callback");
    expect(googleCallbackRes.status()).toBe(404);
    await expect(
      page.getByRole("button", { name: /Google/i }),
    ).toHaveCount(0);

    // Demo Family Sign-In Modal validation & Form Flow -> navigates to /dashboard, persists across reload, Sign Out works
    const sessionRes = await request.get("/api/auth/session");
    expect(sessionRes.ok()).toBe(true);
    const sessionJson = (await sessionRes.json()) as {
      authenticated: boolean;
    };
    expect(sessionJson.authenticated).toBe(false);

    await page
      .getByRole("button", { name: /Demo Family Sign In/i })
      .click();
    const authDialog = page.getByRole("dialog", { name: /Sign in to VayuGuard/i });
    await expect(authDialog).toBeVisible();
    await expect(
      authDialog.getByRole("button", { name: /Google/i }),
    ).toHaveCount(0);

    // Invalid email triggers accessible validation alert and aria-invalid
    const emailInput = authDialog.getByLabel("Email (optional)");
    await emailInput.fill("not-an-email");
    await authDialog
      .getByRole("button", { name: /Sign in as Demo Family/i })
      .click();
    await expect(authDialog.getByRole("alert")).toContainText(/valid email/i);
    await expect(emailInput).toHaveAttribute("aria-invalid", "true");

    const demoFamilyName = `Verma Family ${Date.now().toString().slice(-4)}`;
    await authDialog.getByLabel("Family or Name").fill(demoFamilyName);
    await emailInput.fill("verma@vayuguard.local");

    const demoAuthPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/demo") && res.request().method() === "POST",
    );
    await authDialog
      .getByRole("button", { name: /Sign in as Demo Family/i })
      .click();
    const demoAuthRes = await demoAuthPromise;
    expect(demoAuthRes.status()).toBe(200);

    await page.waitForURL("**/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("VayuGuard");
    await expect(page.getByText(demoFamilyName).first()).toBeVisible();
    await expect(page.getByText("Demo Family").first()).toBeVisible();

    // Reload /dashboard and confirm HttpOnly session cookie persists
    await page.reload();
    await expect(page.getByText(demoFamilyName).first()).toBeVisible();
    const signOutBtn = page.getByRole("button", { name: /Sign Out/i });
    await expect(signOutBtn).toBeVisible();

    // Sign Out clears session and persists signed-out state across reload
    const logoutPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/auth/logout") && res.request().method() === "POST",
    );
    await signOutBtn.click();
    expect((await logoutPromise).status()).toBe(200);
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  });

  test("1. dashboard (/dashboard): security headers, health check, weather telemetry card, and 24h scrubber & table", async ({
    page,
    request,
  }) => {
    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBe(true);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      database: boolean;
      aiConfigured: boolean;
      timestampIso: string;
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.database).toBe(true);
    expect(typeof healthJson.aiConfigured).toBe("boolean");

    const pageRes = await request.get("/dashboard");
    expect(pageRes.ok()).toBe(true);
    const headers = pageRes.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["content-security-policy"]).toContain("default-src 'self'");

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("VayuGuard");
    await expect(page.locator("header").getByRole("link", { name: /^Home$/i })).toHaveCount(0);
    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();

    // Seeded New Delhi & Bengaluru household profiles and live banner telemetry
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();
    await expect(page.getByText(/Bengaluru, India/i).first()).toBeVisible();
    await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();
    await expect(page.getByText(/Winter Inversion Trap Risk/i)).toBeVisible();
    await expect(page.getByText(/Best Ventilation Window/i).first()).toBeVisible();

    // Weather Telemetry Card (8 primary + extended AccuWeather comfort tiles)
    const weatherCard = page.getByLabel("Live atmospheric and weather telemetry");
    await expect(weatherCard).toBeVisible();
    await expect(weatherCard.getByText("Temperature")).toBeVisible();
    await expect(weatherCard.getByText("Feels Like")).toBeVisible();
    await expect(weatherCard.getByText("Humidity")).toBeVisible();
    await expect(weatherCard.getByText("Wind & Compass")).toBeVisible();
    await expect(weatherCard.getByText("Pressure")).toBeVisible();
    await expect(weatherCard.getByText(/↑ Rising|↔ Steady|↓ Falling/)).toBeVisible();
    await expect(weatherCard.getByText("Precipitation")).toBeVisible();
    await expect(weatherCard.getByText("Boundary Layer")).toBeVisible();
    await expect(weatherCard.getByText("UV Index")).toBeVisible();
    await expect(weatherCard.getByText("RealFeel Shade")).toBeVisible();
    await expect(weatherCard.getByText("Wind Gusts")).toBeVisible();
    await expect(weatherCard.getByText("Dew Point")).toBeVisible();
    await expect(weatherCard.getByText("Indoor Comfort")).toBeVisible();
    await expect(weatherCard.getByText(/Est\. @ 21°C/i)).toBeVisible();
    await expect(weatherCard.getByText("Cloud Cover")).toBeVisible();
    await expect(weatherCard.getByText("Visibility")).toBeVisible();
    await expect(
      weatherCard.getByText(
        /Google Weather|Open-Meteo Weather|Seasonal Weather Fallback/i,
      ),
    ).toBeVisible();

    // AccuWeather 6-Pollutant Cards + Air Quality Scale Tab Toggle (click & ArrowRight/ArrowLeft) + <details> disclosures
    const aqBanner = page.locator("#aq-banner-section");
    const healthAdvisoryDetails = aqBanner
      .locator("details")
      .filter({ hasText: "Health Advisory" });
    await healthAdvisoryDetails.locator("summary").click();
    await expect(healthAdvisoryDetails).toHaveJSProperty("open", true);
    await expect(healthAdvisoryDetails.locator("p")).toBeVisible();

    const inversionDetails = aqBanner
      .locator("details")
      .filter({ hasText: "Details" });
    await inversionDetails.locator("summary").click();
    await expect(inversionDetails).toHaveJSProperty("open", true);
    await expect(inversionDetails.locator("p")).toBeVisible();

    const pollutantsPanel = aqBanner.locator("#aq-panel-pollutants");
    await expect(pollutantsPanel).toBeVisible();
    for (const pollutantName of ["PM2.5", "PM10", "NO₂", "SO₂", "CO", "O₃"]) {
      await expect(pollutantsPanel.getByText(pollutantName, { exact: true })).toBeVisible();
    }
    const pollutantGuides = pollutantsPanel.getByRole("button", { name: /Guide/i });
    await expect(pollutantGuides.first()).toHaveAttribute("aria-expanded", "false");
    await expect(pollutantGuides.first()).toHaveAttribute("aria-controls", "pollutant-guide-pm25");
    await pollutantGuides.first().click();
    await expect(pollutantGuides.first()).toHaveAttribute("aria-expanded", "true");
    await expect(pollutantsPanel.locator("#pollutant-guide-pm25")).toBeVisible();
    await pollutantGuides.nth(1).click();
    await expect(pollutantGuides.nth(1)).toHaveAttribute("aria-expanded", "true");
    await expect(pollutantGuides.first()).toHaveAttribute("aria-expanded", "false");

    const pollutantsTab = aqBanner.getByRole("tab", { name: "Current Pollutants" });
    const scaleTab = aqBanner.getByRole("tab", { name: "Air Quality Scale" });
    await pollutantsTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(scaleTab).toHaveAttribute("aria-selected", "true");
    await expect(scaleTab).toBeFocused();
    const scalePanel = aqBanner.locator("#aq-panel-scale");
    await expect(scalePanel).toBeVisible();
    await expect(scalePanel.getByText("Current", { exact: true })).toBeVisible();
    await expect(scalePanel.getByText("0 – 50")).toBeVisible();

    await page.keyboard.press("ArrowLeft");
    await expect(pollutantsTab).toHaveAttribute("aria-selected", "true");
    await expect(pollutantsTab).toBeFocused();

    // 24h Scrubber + Activity Safety Matrix + Accessible Hourly Data Table
    const scrubber = page.getByLabel(/Scrub 24h Window/i);
    await scrubber.fill("6");
    await expect(page.getByText("Mask Grade").first()).toBeVisible();
    await expect(page.getByText("Walk / Jog").first()).toBeVisible();

    const tableToggle = page.getByRole("button", {
      name: /Show Hourly Data Table/i,
    });
    await tableToggle.click();
    await expect(
      page.getByRole("table", { name: /24-hour hourly air quality/i }),
    ).toBeVisible();
  });

  test("1b. initial /dashboard load runs impact simulator once without idle loop or aborted simulation fetches", async ({
    page,
  }) => {
    const simulateEvents: Array<{ status: string }> = [];
    page.on("requestfinished", async (req) => {
      if (req.url().includes("/api/impact/simulate") && req.method() === "POST") {
        const res = await req.response();
        simulateEvents.push({ status: String(res?.status() ?? "none") });
      }
    });
    page.on("requestfailed", (req) => {
      if (req.url().includes("/api/impact/simulate") && req.method() === "POST") {
        simulateEvents.push({
          status: `failed:${req.failure()?.errorText ?? "unknown"}`,
        });
      }
    });

    await page.goto("/dashboard");
    await expect(
      page.getByText(/Simulated Daily Exposure & Emissions Impact/i),
    ).toBeVisible();
    // Wait 700ms idle to confirm zero polling/looping or delayed aborts occur
    await page.waitForTimeout(700);

    expect(simulateEvents).toEqual([{ status: "200" }]);
  });

  test("2. /dashboard live city search, AQI standard toggle (US EPA 2024 <-> India CPCB NAQI), and invalid city 404 alert", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();

    const header = page.locator("header");
    const usEpaBtn = header.getByRole("button", { name: "US EPA 2024" });
    const indiaCpcbBtn = header.getByRole("button", { name: "India CPCB NAQI" });
    await expect(usEpaBtn).toBeVisible();
    await expect(indiaCpcbBtn).toBeVisible();

    // True round-trip standard toggle asserting rendered standard label changes
    const aqBanner = page.locator("#aq-banner-section");
    const currentIsIndia =
      (await indiaCpcbBtn.getAttribute("aria-pressed")) === "true";
    if (currentIsIndia) {
      const toUsReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") &&
          res.url().includes("standard=US_EPA"),
      );
      await usEpaBtn.click();
      expect((await toUsReq).ok()).toBe(true);
      await expect(usEpaBtn).toHaveAttribute("aria-pressed", "true");
      await expect(aqBanner.getByText(/US EPA 2024 \(India CPCB NAQI:/i)).toBeVisible();

      const toIndiaReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") &&
          res.url().includes("standard=INDIA_CPCB"),
      );
      await indiaCpcbBtn.click();
      expect((await toIndiaReq).ok()).toBe(true);
      await expect(indiaCpcbBtn).toHaveAttribute("aria-pressed", "true");
      await expect(aqBanner.getByText(/India CPCB NAQI \(US EPA 2024:/i)).toBeVisible();
    } else {
      const toIndiaReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") &&
          res.url().includes("standard=INDIA_CPCB"),
      );
      await indiaCpcbBtn.click();
      expect((await toIndiaReq).ok()).toBe(true);
      await expect(indiaCpcbBtn).toHaveAttribute("aria-pressed", "true");
      await expect(aqBanner.getByText(/India CPCB NAQI \(US EPA 2024:/i)).toBeVisible();

      const toUsReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") &&
          res.url().includes("standard=US_EPA"),
      );
      await usEpaBtn.click();
      expect((await toUsReq).ok()).toBe(true);
      await expect(usEpaBtn).toHaveAttribute("aria-pressed", "true");
      await expect(aqBanner.getByText(/US EPA 2024 \(India CPCB NAQI:/i)).toBeVisible();
    }

    // Empty city search triggers client validation alert and aria-invalid
    const cityInput = page.getByLabel("Search city for live air quality");
    const checkCityBtn = header.getByRole("button", { name: /Check City/i });
    await cityInput.fill("   ");
    await checkCityBtn.click();
    await expect(header.getByRole("alert")).toContainText(/enter a city name/i);
    await expect(cityInput).toHaveAttribute("aria-invalid", "true");

    await cityInput.fill("London");
    const validSearchPromise = page.waitForResponse((res) =>
      airQualityCityMatches(res.url(), "london"),
    );
    await checkCityBtn.click();
    const validRes = await validSearchPromise;
    expect(validRes.ok()).toBe(true);
    await expect(
      page.getByRole("heading", { level: 2, name: /London/i }),
    ).toBeVisible();

    // Invalid city triggers 404 and renders inline accessible alert
    const invalidCity = "AtlantisInvalidCity99999";
    await cityInput.fill(invalidCity);
    const invalidSearchPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/air-quality") &&
        res.url().includes(invalidCity),
    );
    await checkCityBtn.click();
    const invalidRes = await invalidSearchPromise;
    expect(invalidRes.status()).toBe(404);
    await expect(page.getByRole("alert").first()).toBeVisible();
  });

  test("3. /dashboard create, edit, and verify SQLite persistence of family profile across reload", async ({
    page,
    request,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    const uniqueMemberName = `E2E-Tester-${Date.now()}`;
    let createdId: string | null = null;

    try {
      await page.getByRole("button", { name: /New Family Profile/i }).click();
      const createForm = page.getByRole("form", {
        name: /Create new household profile/i,
      });
      await expect(createForm).toBeVisible();

      // Invalid latitude triggers accessible alert + aria-invalid
      const latInput = createForm.getByLabel("Latitude");
      const lonInput = createForm.getByLabel("Longitude");
      await latInput.fill("999");
      await createForm
        .getByRole("button", { name: /Create Household Profile/i })
        .click();
      await expect(createForm.getByRole("alert")).toContainText(/\[-90, 90\]/i);
      await expect(latInput).toHaveAttribute("aria-invalid", "true");

      // Typing negative longitude character-by-character preserves input without snapping to 0
      await lonInput.fill("");
      await lonInput.type("-111.891");
      await expect(lonInput).toHaveValue("-111.891");

      await createForm.getByLabel("City").fill("Salt Lake City");
      await createForm.getByLabel("Country").fill("United States");
      await latInput.fill("40.7608");
      await createForm.getByLabel("Member Name").first().fill(uniqueMemberName);
      await createForm
        .getByLabel("Sensitivity Group")
        .first()
        .selectOption("asthma_copd");

      const createProfilePromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/profiles") &&
          res.request().method() === "POST",
      );
      await createForm
        .getByRole("button", { name: /Create Household Profile/i })
        .click();
      const createRes = await createProfilePromise;
      expect(createRes.status()).toBe(201);
      const createdJson = (await createRes.json()) as {
        profile: { id: string };
      };
      createdId = createdJson.profile.id;

      await expect(page.getByText(uniqueMemberName).first()).toBeVisible();

      // Update profile via Edit Active form (PATCH /api/profiles/:id)
      await page.getByRole("button", { name: /Edit Active/i }).click();
      const editForm = page.getByRole("form", {
        name: /Edit active household profile/i,
      });
      await expect(editForm).toBeVisible();
      await editForm.getByLabel("Daily Commute (km)").fill("14");

      const patchProfilePromise = page.waitForResponse(
        (res) =>
          res.url().includes(`/api/profiles/${createdId}`) &&
          res.request().method() === "PATCH",
      );
      await editForm
        .getByRole("button", { name: /Save Profile Changes/i })
        .click();
      expect((await patchProfilePromise).ok()).toBe(true);

      // Reload page and confirm persistence from SQLite/LibSQL + singular pluralization
      await page.reload();
      await expect(page.getByText(uniqueMemberName).first()).toBeVisible();
      await expect(page.getByText(/\(1 member\)/i)).toBeVisible();
      await expect(page.getByText(/14 km\/day/i)).toBeVisible();

      // Delete created profile using UI trash button and verify removal persists across reload
      const deleteProfilePromise = page.waitForResponse(
        (res) =>
          res.url().includes(`/api/profiles/${createdId}`) &&
          res.request().method() === "DELETE",
      );
      await page
        .getByRole("button", { name: /Delete household profile for Salt Lake City/i })
        .first()
        .click();
      expect((await deleteProfilePromise).status()).toBe(200);
      await expect(page.getByText(uniqueMemberName)).toHaveCount(0);
      createdId = null;

      await page.reload();
      await expect(page.getByText(uniqueMemberName)).toHaveCount(0);
    } finally {
      if (createdId) {
        const deleteRes = await request.delete(
          `/api/profiles/${encodeURIComponent(createdId)}`,
        );
        expect(deleteRes.ok()).toBe(true);
      }
    }
  });

  test("4. /dashboard generate smog plan, Mark Done logging to DB, switch tabs, and inspect Prompt Telemetry drawer", async ({
    page,
    request,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    const generateBtn = page.getByRole("button", {
      name: /Generate Smog Action Plan/i,
    });
    await expect(generateBtn).toBeEnabled();

    const planPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/routines/generate") &&
        res.request().method() === "POST",
    );
    await generateBtn.click();
    const planRes = await planPromise;
    expect(planRes.ok()).toBe(true);

    const tablist = page.getByRole("tablist", {
      name: /Smog action plan sections/i,
    });
    await expect(tablist).toBeVisible();

    // Routine tab: expand "Why this helps" disclosure, test "Test in Simulator", and log to /api/logs
    await page.getByRole("tab", { name: "Low-Emission Daily Routine" }).click();
    await expect(
      page.getByText(/-%?\d+% PM2\.5|%\s*PM2\.5/i).first(),
    ).toBeVisible();

    const whyDetails = page
      .locator("#plan-panel-routine details")
      .filter({ hasText: "Why this helps" })
      .first();
    await whyDetails.locator("summary").click();
    await expect(whyDetails).toHaveJSProperty("open", true);
    await expect(whyDetails.locator("p")).toBeVisible();

    let createdLogId: string | null = null;
    try {
      const markDoneBtn = page
        .getByRole("button", { name: /Mark Done & Log Impact/i })
        .first();
      await expect(markDoneBtn).toBeVisible();
      const markLogPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/logs") && res.request().method() === "POST",
      );
      await markDoneBtn.click();
      const markLogRes = await markLogPromise;
      expect(markLogRes.status()).toBe(201);
      const markLogJson = (await markLogRes.json()) as {
        log: { id: string; title: string };
      };
      createdLogId = markLogJson.log.id;
      await expect(
        page.getByRole("button", { name: /Logged to Tracker/i }).first(),
      ).toBeVisible();

      // Verify remaining tabs & all disclosures
      await page.getByRole("tab", { name: "Indoor Air Quality Hacks" }).click();
      const safetyDetails = page
        .locator("#plan-panel-hacks details")
        .filter({ hasText: /Safety note:/i })
        .first();
      await expect(safetyDetails).toBeVisible();
      await safetyDetails.locator("summary").click();
      await expect(safetyDetails).toHaveJSProperty("open", true);
      await expect(safetyDetails.locator("p")).toBeVisible();

      await page.getByRole("tab", { name: "Sustainable Alternatives" }).click();
      await expect(page.getByText(/kg CO2e\/wk/i).first()).toBeVisible();

      await page.getByRole("tab", { name: "Community / RWA Advisory" }).click();
      await expect(
        page.getByText(/100-Home Neighborhood Carbon Reduction/i),
      ).toBeVisible();
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.getByRole("button", { name: /Copy Bulletin/i }).click();
      await expect(
        page.getByRole("button", { name: /Copied Bulletin/i }),
      ).toBeVisible();

      // Test in Simulator button from Routine tab updates simulator badge
      await page.getByRole("tab", { name: "Low-Emission Daily Routine" }).click();
      await page.getByRole("button", { name: /Test in Simulator/i }).first().click();
      await expect(page.getByText(/Testing:/i).first()).toBeVisible();

      // Expand GenAI Prompt & Grounding Telemetry drawer
      const telemetryToggle = page.getByRole("button", {
        name: /Inspect GenAI Prompt & Grounding/i,
      });
      await telemetryToggle.click();
      await expect(telemetryToggle).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByText(/gemini-/i).first()).toBeVisible();
      await expect(
        page.getByText(/gemini-live|deterministic-fallback/i).first(),
      ).toBeVisible();
      await expect(page.getByText(/Grounded Context Digest/i)).toBeVisible();
      await expect(page.getByText(/System Prompt Preview/i)).toBeVisible();
    } finally {
      if (createdLogId) {
        const cleanupRes = await request.delete(
          `/api/logs?id=${encodeURIComponent(createdLogId)}`,
        );
        expect(cleanupRes.ok()).toBe(true);
      }
    }
  });

  test("5. /dashboard Direct Impact Simulator scenario presets, manual switches, and persistent Community Tracker log", async ({
    page,
    request,
  }) => {
    await page.goto("/dashboard");
    await expect(
      page.getByText(/Simulated Daily Exposure & Emissions Impact/i),
    ).toBeVisible();

    const beforeCo2Text = await page
      .getByText("CO2e Saved", { exact: true })
      .locator("..")
      .innerText();

    // Click "Clean Commute + Induction" scenario preset chip
    const presetSimPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/impact/simulate") &&
        res.request().method() === "POST",
    );
    const cleanCommutePresetBtn = page.getByRole("button", {
      name: "Clean Commute + Induction",
    });
    await cleanCommutePresetBtn.click();
    expect((await presetSimPromise).ok()).toBe(true);
    await expect(cleanCommutePresetBtn).toHaveAttribute("aria-pressed", "true");

    const transitSwitch = page.getByRole("switch", {
      name: /Shift Commute to Transit\/EV/i,
    });
    const inductionSwitch = page.getByRole("switch", {
      name: /Switch to Induction/i,
    });
    await expect(transitSwitch).toHaveAttribute("aria-checked", "true");
    await expect(inductionSwitch).toHaveAttribute("aria-checked", "true");

    // Also toggle HEPA Air Purifier switch manually
    const hepaSwitch = page.getByRole("switch", { name: /HEPA Air Purifier/i });
    const manualSimPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/impact/simulate") &&
        res.request().method() === "POST",
    );
    await hepaSwitch.click();
    expect((await manualSimPromise).ok()).toBe(true);
    await expect(hepaSwitch).toHaveAttribute("aria-checked", "true");
    const caveatDetails = page
      .locator("#impact-simulator-section details")
      .filter({ hasText: /Berkeley Earth heuristic caveat/i });
    await expect(caveatDetails).toBeVisible();
    await caveatDetails.locator("summary").click();
    await expect(caveatDetails).toHaveJSProperty("open", true);
    await expect(caveatDetails.locator("p")).toContainText(/22 (?:ug\/m3|µg\/m³)/i);
    await expect(page.getByText(/resting adult-days equiv\./i)).toBeVisible();

    await expect
      .poll(async () =>
        page.getByText("CO2e Saved", { exact: true }).locator("..").innerText(),
      )
      .not.toBe(beforeCo2Text);

    let createdLogId: string | null = null;
    try {
      // Log action to SQLite via /api/logs and verify across page reload
      const logPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/logs") && res.request().method() === "POST",
      );
      await page
        .getByRole("button", { name: /Log This Choice to Tracker/i })
        .click();
      const logRes = await logPromise;
      expect(logRes.status()).toBe(201);
      const logJson = (await logRes.json()) as {
        log: { id: string; title: string };
        summary: { totalActionsLogged: number };
      };
      createdLogId = logJson.log.id;

      await expect(page.getByRole("status").first()).toContainText(/Logged/i);

      await page.reload();
      await expect(page.getByText(logJson.log.title).first()).toBeVisible();
      await expect(
        page.getByText(new RegExp(`${logJson.summary.totalActionsLogged} actions?`, "i")),
      ).toBeVisible();

      // Delete action entry via UI trash button and confirm persistence
      const deleteLogPromise = page.waitForResponse(
        (res) =>
          res.url().includes("/api/logs") && res.request().method() === "DELETE",
      );
      await page
        .getByRole("button", { name: `Delete action ${logJson.log.title}` })
        .first()
        .click();
      expect((await deleteLogPromise).ok()).toBe(true);
      createdLogId = null;

      await page.reload();
      await expect(page.getByText(logJson.log.title)).toHaveCount(0);
    } finally {
      if (createdLogId) {
        const deleteRes = await request.delete(
          `/api/logs?id=${encodeURIComponent(createdLogId)}`,
        );
        expect(deleteRes.ok()).toBe(true);
      }
    }
  });

  test("6. /dashboard GenAI Assistant corner launcher, chat validation, grounded Q&A round-trip, telemetry, and auto-scroll", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    // Opens cleanly from bottom-right corner launcher button
    const openAssistantBtn = page.getByRole("button", {
      name: /Open VayuGuard AI Assistant/i,
    });
    await expect(openAssistantBtn).toBeVisible();
    await openAssistantBtn.click();

    await expect(
      page.getByRole("region", {
        name: /Conversation history with VayuGuard Assistant/i,
      }),
    ).toBeVisible();
    await runWcagAudit(page, "dashboard-corner-assistant-open");

    const chatInput = page.getByLabel(
      "Ask VayuGuard Assistant a question about air quality or smog protection",
    );
    const askButton = page.getByRole("button", { name: /Ask VayuGuard/i });
    await expect(askButton).toBeEnabled();

    // Empty/whitespace input triggers accessible validation alert + aria-invalid without calling API
    await chatInput.fill("   ");
    await askButton.click();
    await expect(
      page.getByRole("alert").filter({ hasText: /Please type a question/i }),
    ).toBeVisible();
    await expect(chatInput).toHaveAttribute("aria-invalid", "true");

    // Failed chat response preserves typed input in composer
    const errorDraft = "Preserve my typed prompt on error";
    await page.route("**/api/chat", async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: "Simulated assistant outage" }),
      });
    });
    await chatInput.fill(errorDraft);
    await askButton.click();
    await expect(
      page.getByRole("alert").filter({ hasText: /Simulated assistant outage/i }),
    ).toBeVisible();
    await expect(chatInput).toHaveValue(errorDraft);
    await page.unroute("**/api/chat");

    // Multi-turn grounded chat fills thread and auto-scrolls strictly > 0
    const questions = [
      "When is the safest 2-hour window to open windows today?",
      "Should our elderly asthmatic member wear an N95 outdoors?",
      "How effective is a Corsi-Rosenthal box during thermal inversion?",
    ];
    for (const q of questions) {
      await chatInput.fill(q);
      const chatPromise = page.waitForResponse(
        (res) => res.url().includes("/api/chat") && res.request().method() === "POST",
      );
      await askButton.click();
      expect((await chatPromise).ok()).toBe(true);
      await expect(page.getByText(q).first()).toBeVisible();
      await expect(chatInput).toHaveValue("");
    }
    await expect(page.getByText(/Grounded metrics:/i).first()).toBeVisible();

    const telemetryBtn = page.getByRole("button", { name: /Telemetry/i });
    await expect(telemetryBtn).toBeVisible();
    await telemetryBtn.click();
    await expect(telemetryBtn).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(/Digest:/i)).toBeVisible();

    const threadRegion = page.getByRole("region", {
      name: /Conversation history with VayuGuard Assistant/i,
    });
    await expect(threadRegion).toBeVisible();
    await expect
      .poll(async () =>
        threadRegion.evaluate((el) => ({
          overflows: el.scrollHeight > el.clientHeight,
          scrollTop: el.scrollTop,
        })),
      )
      .toEqual({ overflows: true, scrollTop: expect.any(Number) });
    const scrollCheck = await threadRegion.evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      scrollTop: el.scrollTop,
    }));
    expect(scrollCheck.scrollHeight).toBeGreaterThan(scrollCheck.clientHeight);
    expect(scrollCheck.scrollTop).toBeGreaterThan(0);

    // Minimizing restores focus cleanly back to the corner launcher button
    await page
      .getByRole("button", { name: /Minimize VayuGuard AI Assistant/i })
      .click();
    await expect(openAssistantBtn).toBeVisible();
    await expect(openAssistantBtn).toBeFocused();

    // Opening and pressing Escape also restores focus to launcher
    await openAssistantBtn.click();
    await expect(chatInput).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(openAssistantBtn).toBeVisible();
    await expect(openAssistantBtn).toBeFocused();
  });

  test("7. /dashboard accessibility toggles (High-Contrast & Simple Senior Mode) and full WCAG 2.1 AA AxeBuilder audits across all 3 themes", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();

    // Secondary header row & sticky section bar remain removed
    const header = page.locator("header");
    await expect(page.locator("nav[aria-label='Workspace section quick navigation']")).toHaveCount(0);
    await expect(header.getByText("DB Ready")).toHaveCount(0);
    await expect(header.getByText("Gemini Live")).toHaveCount(0);
    await expect(header.getByRole("button", { name: "New Delhi" })).toHaveCount(0);
    await expect(header.getByRole("button", { name: "High-Contrast" })).toHaveCount(0);

    // Open hourly table & generate plan + open telemetry drawer so all interactive regions are audited
    await page.getByRole("button", { name: /Show Hourly Data Table/i }).click();
    const planPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/routines/generate") &&
        res.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: /Generate Smog Action Plan/i })
      .click();
    expect((await planPromise).ok()).toBe(true);
    await page
      .getByRole("button", { name: /Inspect GenAI Prompt & Grounding/i })
      .click();

    // Audit 1: Default Theme
    await runWcagAudit(page, "dashboard-default-theme");

    const openPaletteBtn = page.getByRole("button", {
      name: /Open command palette/i,
    });
    const paletteDialog = page.getByRole("dialog", {
      name: "Quick command palette",
    });

    // Audit 2: High-Contrast Mode via Quick Jump palette (and verify Safety Note text is black on white)
    await openPaletteBtn.click();
    await paletteDialog
      .getByRole("option", { name: /Enable High-Contrast Mode/i })
      .click();
    await expect(page.locator("[data-contrast='high']")).toBeVisible();
    await page.getByRole("tab", { name: "Indoor Air Quality Hacks" }).click();
    const hcSafety = page
      .locator("#plan-panel-hacks details")
      .filter({ hasText: /Safety note:/i })
      .first();
    await hcSafety.locator("summary").click();
    const safetyParagraphColors = await hcSafety.locator("p").evaluate((el) => {
      const style = window.getComputedStyle(el);
      const box = window.getComputedStyle(el.parentElement as Element);
      return { color: style.color, bg: box.backgroundColor };
    });
    expect(safetyParagraphColors.color).toBe("rgb(0, 0, 0)");
    expect(safetyParagraphColors.bg).toBe("rgb(255, 255, 255)");
    await runWcagAudit(page, "dashboard-high-contrast-mode");

    // Turn off High-Contrast and test Simple Senior Mode
    await openPaletteBtn.click();
    await paletteDialog
      .getByRole("option", { name: /Disable High-Contrast Mode/i })
      .click();
    await expect(page.locator("[data-contrast='standard']")).toBeVisible();

    await openPaletteBtn.click();
    await paletteDialog
      .getByRole("option", { name: /Enable Simple Senior Mode/i })
      .click();
    await expect(page.locator("[data-senior='true']")).toBeVisible();
    await expect(
      page.getByText(/Plain-Language Summary for Today:/i),
    ).toBeVisible();
    await runWcagAudit(page, "dashboard-simple-senior-mode");
  });

  test("8. /dashboard multi-horizon forecast (#extended-forecast-section), astronomy & 8 health/activity cards (#astronomy-health-section), and ventilation chart weather toggle & hourly cards (#ventilation-section)", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    // Extended Forecast Section (Day & Night, 4-Period, 5-Day accordion; no 2h Washout card)
    const extendedSection = page.locator("#extended-forecast-section");
    await expect(extendedSection).toBeVisible();
    await expect(
      extendedSection.getByRole("heading", {
        name: /Multi-Horizon Weather & Smog Forecast/i,
      }),
    ).toBeVisible();
    await expect(
      extendedSection.getByText(/Next-2h Washout & Precipitation Cast/i),
    ).toHaveCount(0);
    await expect(extendedSection.getByText(/15-min intervals/i)).toHaveCount(0);
    await expect(extendedSection.getByText(/Today Daytime/i)).toBeVisible();
    await expect(extendedSection.getByText(/Tonight ·/i)).toBeVisible();
    await expect(
      extendedSection.getByText(/4-Period Sub-Day Breakdown/i),
    ).toBeVisible();
    for (const periodLabel of ["Morning", "Afternoon", "Evening", "Overnight"]) {
      await expect(
        extendedSection.getByText(periodLabel, { exact: true }),
      ).toBeVisible();
    }
    await expect(
      extendedSection.getByText(/5-Day Weather & Air Quality Outlook/i),
    ).toBeVisible();
    await expect(extendedSection.getByText("AQ >5d N/A")).toHaveCount(0);

    const fiveDayRows = extendedSection.locator(
      "button[aria-controls^='daily-panel-']",
    );
    expect(await fiveDayRows.count()).toBe(5);

    await fiveDayRows.first().click();
    await expect(fiveDayRows.first()).toHaveAttribute("aria-expanded", "true");
    await expect(extendedSection.getByText("RealFeel Hi / Lo")).toBeVisible();
    await expect(extendedSection.getByText("Air Quality Window")).toBeVisible();
    await expect(
      extendedSection.locator("[id^='daily-panel-']").getByText(/AQI \d+/),
    ).toBeVisible();

    // Astronomy & Health Matrix Section (Sun/Moon + 8 Health & Activity Cards + Detail Chart)
    const astroHealthSection = page.locator("#astronomy-health-section");
    await expect(astroHealthSection).toBeVisible();
    await expect(
      astroHealthSection.getByText(/Solar Arc & Daylight/i),
    ).toBeVisible();
    await expect(astroHealthSection.getByText("Sunrise")).toBeVisible();
    await expect(astroHealthSection.getByText("Sunset")).toBeVisible();
    await expect(
      astroHealthSection.getByText(/Lunar Cycle & Illumination/i),
    ).toBeVisible();
    await expect(astroHealthSection.getByText("Moonrise")).toBeVisible();
    await expect(astroHealthSection.getByText("Moonset")).toBeVisible();

    const healthCardLabels = [
      "Asthma & Airway",
      "Sinus Pressure",
      "Dust & Dander",
      "Outdoor Running",
      "Cycling",
      "Driving Visibility",
      "Window Airing",
      "Pollen & Allergens",
    ] as const;

    for (const label of healthCardLabels) {
      await expect(
        astroHealthSection.getByRole("button", { name: new RegExp(label, "i") }),
      ).toBeVisible();
    }

    const detailDrawer = astroHealthSection.locator("#health-card-detail-drawer");
    const runningBtn = astroHealthSection.getByRole("button", {
      name: /Outdoor Running/i,
    });
    await runningBtn.click();
    await expect(runningBtn).toHaveAttribute("aria-expanded", "true");
    await expect(detailDrawer).toContainText(/Outdoor Running — Factor Breakdown/i);
    await expect(detailDrawer).toContainText(/5-Day Outlook \(Outdoor Running\)/i);

    const asthmaBtn = astroHealthSection.getByRole("button", {
      name: /Asthma & Airway/i,
    });
    await asthmaBtn.click();
    await expect(asthmaBtn).toHaveAttribute("aria-expanded", "true");
    await expect(detailDrawer).toContainText(/Asthma & Airway — Factor Breakdown/i);
    await expect(detailDrawer).toContainText(/5-Day Outlook \(Asthma & Airway\)/i);

    const pollenBtn = astroHealthSection.getByRole("button", {
      name: /Pollen & Allergens/i,
    });
    await pollenBtn.click();
    await expect(pollenBtn).toHaveAttribute("aria-expanded", "true");
    await expect(detailDrawer).toContainText(/Pollen & Allergens — Factor Breakdown/i);
    await expect(detailDrawer).toContainText(/Europe|grains\/m³/i);

    // Re-clicking active card collapses detail drawer cleanly
    await pollenBtn.click();
    await expect(pollenBtn).toHaveAttribute("aria-expanded", "false");
    await expect(detailDrawer).toHaveCount(0);

    // Ventilation Section (PM2.5 vs Temp/Wind/Humidity toggle + Hourly Cards View)
    const ventilationSection = page.locator("#ventilation-section");
    await expect(ventilationSection).toBeVisible();

    const pm25ModeBtn = ventilationSection.getByRole("button", {
      name: /PM2\.5 & Inversion/i,
    });
    const weatherModeBtn = ventilationSection.getByRole("button", {
      name: /Temp, Wind & Humidity/i,
    });
    await expect(pm25ModeBtn).toHaveAttribute("aria-pressed", "true");
    await weatherModeBtn.click();
    await expect(weatherModeBtn).toHaveAttribute("aria-pressed", "true");
    await expect(ventilationSection.getByText("Temp (°C)", { exact: true })).toBeVisible();
    await expect(ventilationSection.getByText("Wind (km/h)", { exact: true })).toBeVisible();
    await expect(ventilationSection.getByText("Humidity (%)", { exact: true })).toBeVisible();
    await expect(
      ventilationSection.getByRole("img", {
        name: /24-hour temperature, wind speed, and relative humidity chart/i,
      }),
    ).toBeVisible();

    await pm25ModeBtn.click();
    await expect(pm25ModeBtn).toHaveAttribute("aria-pressed", "true");

    const hourlyCardsBtn = ventilationSection.getByRole("button", {
      name: /(Show|Hide) Hourly Cards View/i,
    });
    await hourlyCardsBtn.click();
    await expect(hourlyCardsBtn).toHaveAttribute("aria-expanded", "true");
    const hourlyCardsRegion = ventilationSection.getByRole("region", {
      name: "24-hour hourly forecast cards",
    });
    await expect(hourlyCardsRegion).toBeVisible();
    const hourCardButtons = hourlyCardsRegion.getByRole("button");
    await expect(hourCardButtons).toHaveCount(24);
    await hourCardButtons.nth(3).click();
    await expect(hourCardButtons.nth(3)).toHaveAttribute("aria-pressed", "true");
  });

  test("9. /dashboard Ctrl+K Command Palette opens, traps Tab focus, navigates via Arrow keys, jumps sections without header scroll-yank, switches city, and closes on Escape", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    const openPaletteBtn = page.getByRole("button", {
      name: /Open command palette/i,
    });
    await expect(openPaletteBtn).toBeVisible();

    // Open with Ctrl+K keyboard shortcut and verify combobox + arrow-key navigation + Tab focus trap
    await page.keyboard.press("Control+k");
    const paletteDialog = page.getByRole("dialog", {
      name: "Quick command palette",
    });
    await expect(paletteDialog).toBeVisible();

    const filterInput = paletteDialog.getByRole("combobox");
    await expect(filterInput).toBeFocused();
    const initialDescendant = await filterInput.getAttribute("aria-activedescendant");
    await page.keyboard.press("ArrowDown");
    const nextDescendant = await filterInput.getAttribute("aria-activedescendant");
    expect(nextDescendant).toBeTruthy();
    expect(nextDescendant).not.toBe(initialDescendant);

    // Tab focus trap cycles strictly inside paletteDialog
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      const insideDialog = await paletteDialog.evaluate((dialog) =>
        dialog.contains(document.activeElement),
      );
      expect(insideDialog).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    const stillInsideAfterShiftTab = await paletteDialog.evaluate((dialog) =>
      dialog.contains(document.activeElement),
    );
    expect(stillInsideAfterShiftTab).toBe(true);

    // Closes on Escape and restores focus to trigger
    await page.keyboard.press("Escape");
    await expect(paletteDialog).not.toBeVisible();

    // Navigates to section without yanking scroll back to header
    await openPaletteBtn.click();
    await expect(paletteDialog).toBeVisible();
    await filterInput.fill("5-Day");
    await paletteDialog
      .getByRole("option", {
        name: /Day\/Night & 5-Day Forecast/i,
      })
      .click();
    await expect(paletteDialog).not.toBeVisible();
    await expect
      .poll(async () => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(200);

    // Switches benchmark city via Command Palette
    await openPaletteBtn.click();
    await expect(paletteDialog).toBeVisible();
    await filterInput.fill("London");
    const londonSwitchReq = page.waitForResponse((res) =>
      airQualityCityMatches(res.url(), "london"),
    );
    await paletteDialog
      .getByRole("option", { name: /Switch city to London/i })
      .click();
    expect((await londonSwitchReq).ok()).toBe(true);
    await expect(paletteDialog).not.toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: /London, United Kingdom/i }),
    ).toBeVisible();
  });

  test("10. responsive layout (390x844 mobile & 1440x900 desktop) zero horizontal overflow and WCAG 2.1 AA audits across all 3 themes", async ({
    page,
  }) => {
    const assertZeroOverflow = async (label: string) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        dims.scrollWidth,
        `[${label}] Horizontal overflow: scrollWidth=${dims.scrollWidth} > innerWidth+2=${dims.innerWidth + 2}`,
      ).toBeLessThanOrEqual(dims.innerWidth + 2);
    };

    const viewports = [
      { name: "desktop", width: 1440, height: 900 },
      { name: "mobile", width: 390, height: 844 },
    ] as const;

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Landing page (/) overflow & WCAG audit
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText(/AQI \d+/i).first()).toBeVisible();
      await expect(page.getByText(/WHO 24h limit/i)).toHaveCount(0);
      await assertZeroOverflow(`${vp.name}-landing-default`);
      await runWcagAudit(page, `${vp.name}-landing-default`);

      // Dashboard (/dashboard) Default, High-Contrast & Simple Senior overflow & WCAG audits
      await page.goto("/dashboard");
      await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();
      await expect(page.locator("#extended-forecast-section")).toBeVisible();
      await expect(page.locator("#astronomy-health-section")).toBeVisible();

      await assertZeroOverflow(`${vp.name}-dashboard-default`);
      await runWcagAudit(page, `${vp.name}-dashboard-default`);

      const openPaletteBtn = page.getByRole("button", {
        name: /Open command palette/i,
      });
      const paletteDialog = page.getByRole("dialog", {
        name: "Quick command palette",
      });

      await openPaletteBtn.click();
      await paletteDialog
        .getByRole("option", { name: /Enable High-Contrast Mode/i })
        .click();
      await expect(page.locator("[data-contrast='high']")).toBeVisible();
      await assertZeroOverflow(`${vp.name}-dashboard-high-contrast`);
      await runWcagAudit(page, `${vp.name}-dashboard-high-contrast`);

      await openPaletteBtn.click();
      await paletteDialog
        .getByRole("option", { name: /Disable High-Contrast Mode/i })
        .click();
      await expect(page.locator("[data-contrast='standard']")).toBeVisible();

      await openPaletteBtn.click();
      await paletteDialog
        .getByRole("option", { name: /Enable Simple Senior Mode/i })
        .click();
      await expect(page.locator("[data-senior='true']")).toBeVisible();
      await assertZeroOverflow(`${vp.name}-dashboard-simple-senior`);
      await runWcagAudit(page, `${vp.name}-dashboard-simple-senior`);

      // Reset Simple Senior Mode so next viewport iteration starts cleanly
      await openPaletteBtn.click();
      await paletteDialog
        .getByRole("option", { name: /Disable Simple Senior Mode/i })
        .click();
      await expect(page.locator("[data-senior='false']")).toBeVisible();
    }

    // Verify mobile 390px AI Assistant heading is never crushed
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /Open VayuGuard AI Assistant/i }).click();
    const assistantHeadingWidth = await page
      .locator("#copilot-chat-heading")
      .evaluate((el) => el.clientWidth);
    expect(assistantHeadingWidth).toBeGreaterThan(120);
    await page.keyboard.press("Escape");

    // Also audit open CommandPalette modal on desktop Default theme
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /Open command palette/i }).click();
    await expect(
      page.getByRole("dialog", { name: "Quick command palette" }),
    ).toBeVisible();
    await runWcagAudit(page, "desktop-command-palette-dialog");
    await page.keyboard.press("Escape");
  });
});
