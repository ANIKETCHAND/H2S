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
  test("0. landing page (/): quick-check widget, exposure teaser slider, solution tabs, Google/Demo sign-in persistence, sign out, and WCAG 2.1 AA audit", async ({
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

    // Interactive Landing City Quick-Check widget
    const quickCheckSection = page.locator("#quick-check");
    await expect(quickCheckSection.getByText(/Live AQI/i)).toBeVisible();

    const londonQuickReq = page.waitForResponse((res) =>
      airQualityCityMatches(res.url(), "london"),
    );
    await quickCheckSection.getByRole("button", { name: "London" }).click();
    expect((await londonQuickReq).ok()).toBe(true);
    await expect(quickCheckSection.getByText(/Live AQI · London/i)).toBeVisible();
    await expect(
      quickCheckSection.getByRole("link", { name: /Open London in Workspace/i }),
    ).toBeVisible();

    // Switch landing quick-check standard between US EPA 2024 and India CPCB NAQI
    const indiaQuickReq = page.waitForResponse(
      (res) =>
        res.url().includes("/api/air-quality") &&
        res.url().includes("standard=INDIA_CPCB"),
    );
    await quickCheckSection
      .getByRole("button", { name: "India CPCB NAQI" })
      .click();
    expect((await indiaQuickReq).ok()).toBe(true);

    // Search custom city in landing quick-check
    const quickInput = quickCheckSection.getByLabel(
      "Search city for quick air quality preview",
    );
    await quickInput.fill("Salt Lake City");
    const slcQuickReq = page.waitForResponse((res) =>
      airQualityCityMatches(res.url(), "salt lake city"),
    );
    await quickCheckSection.getByRole("button", { name: /Check City/i }).click();
    expect((await slcQuickReq).ok()).toBe(true);
    await expect(
      quickCheckSection.getByText(/Live AQI · Salt Lake City/i),
    ).toBeVisible();

    // Interactive Exposure Teaser Slider & Protection Stack Radio Group
    const teaserSection = page.locator("#exposure-teaser");
    const pm25Slider = teaserSection.getByLabel("Ambient Outdoor PM2.5");
    await pm25Slider.fill("220");
    await expect(teaserSection.getByText("220 µg/m³").first()).toBeVisible();

    const beforeDoseText = await teaserSection
      .getByText("PM2.5 Dose Avoided")
      .locator("..")
      .innerText();
    await teaserSection.getByRole("radio", { name: "HEPA + N95/KN95" }).click();
    await expect(
      teaserSection.getByRole("radio", { name: "HEPA + N95/KN95" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect
      .poll(async () =>
        teaserSection.getByText("PM2.5 Dose Avoided").locator("..").innerText(),
      )
      .not.toBe(beforeDoseText);

    // 3-Step Interactive Solution Showcase Tabs
    const showcaseSection = page.locator("#solution-showcase");
    await showcaseSection.getByRole("tab", { name: /STEP 02/i }).click();
    await expect(showcaseSection.getByRole("tabpanel")).toContainText(
      /Gemini Structured JSON/i,
    );
    await showcaseSection.getByRole("tab", { name: /STEP 03/i }).click();
    await expect(showcaseSection.getByRole("tabpanel")).toContainText(
      /EPA Exposure Factors Handbook/i,
    );

    // Full WCAG 2.1 AA AxeBuilder audit on / Landing Page
    await runWcagAudit(page, "landing-page-default");

    // Google/Demo Sign-In Modal & Form Flow -> navigates to /dashboard, persists across reload, Sign Out works
    const sessionRes = await request.get("/api/auth/session");
    expect(sessionRes.ok()).toBe(true);
    const sessionJson = (await sessionRes.json()) as {
      googleOAuthConfigured: boolean;
    };

    await page
      .getByRole("button", { name: /Continue with Google \/ Demo/i })
      .click();
    const authDialog = page.getByRole("dialog", { name: /Sign in to VayuGuard/i });
    await expect(authDialog).toBeVisible();

    if (!sessionJson.googleOAuthConfigured) {
      await authDialog
        .getByRole("button", { name: /Continue with Google/i })
        .click();
      await expect(
        authDialog.getByText(
          /Google OAuth Client ID is not configured in this local environment/i,
        ),
      ).toBeVisible();
    }

    const demoFamilyName = `Verma Family ${Date.now().toString().slice(-4)}`;
    await authDialog.getByLabel("Family or Name").fill(demoFamilyName);
    await authDialog.getByLabel("Email (optional)").fill("verma@vayuguard.local");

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

  test("1. dashboard (/dashboard): security headers, health check, weather telemetry card, map explorer, and 24h scrubber & table", async ({
    page,
    request,
  }) => {
    const healthRes = await request.get("/api/health");
    expect(healthRes.ok()).toBe(true);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      database: boolean;
      aiConfigured: boolean;
      mapsConfigured: boolean;
      googleOAuthConfigured: boolean;
      timestampIso: string;
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.database).toBe(true);
    expect(typeof healthJson.googleOAuthConfigured).toBe("boolean");

    const mapsConfigRes = await request.get("/api/maps/config");
    expect(mapsConfigRes.ok()).toBe(true);
    const mapsConfigJson = (await mapsConfigRes.json()) as {
      interactiveGoogleMaps: boolean;
      browserApiKey: string | null;
      heatmapTileProxyPath: string;
    };
    expect(mapsConfigJson.heatmapTileProxyPath).toBe("/api/maps/aq-tile");

    const pageRes = await request.get("/dashboard");
    expect(pageRes.ok()).toBe(true);
    const headers = pageRes.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["content-security-policy"]).toContain("default-src 'self'");

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("VayuGuard");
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

    // AccuWeather 6-Pollutant Cards + Air Quality Scale Tab Toggle
    const aqBanner = page.locator("#aq-banner-section");
    const pollutantsPanel = aqBanner.locator("#aq-panel-pollutants");
    await expect(pollutantsPanel).toBeVisible();
    for (const pollutantName of ["PM2.5", "PM10", "NO₂", "SO₂", "CO", "O₃"]) {
      await expect(pollutantsPanel.getByText(pollutantName, { exact: true })).toBeVisible();
    }
    const pollutantGuides = pollutantsPanel.getByRole("button", { name: /Guide/i });
    await expect(pollutantGuides.first()).toHaveAttribute("aria-expanded", "true");
    await pollutantGuides.nth(1).click();
    await expect(pollutantGuides.nth(1)).toHaveAttribute("aria-expanded", "true");

    const scaleTab = aqBanner.getByRole("tab", { name: "Air Quality Scale" });
    await scaleTab.click();
    await expect(scaleTab).toHaveAttribute("aria-selected", "true");
    const scalePanel = aqBanner.locator("#aq-panel-scale");
    await expect(scalePanel).toBeVisible();
    await expect(scalePanel.getByText("Current", { exact: true })).toBeVisible();
    await expect(scalePanel.getByText("0 – 50")).toBeVisible();

    const pollutantsTab = aqBanner.getByRole("tab", { name: "Current Pollutants" });
    await pollutantsTab.click();
    await expect(pollutantsTab).toHaveAttribute("aria-selected", "true");

    // Interactive Smog & Wind-Plume Geo Explorer (layers, zoom, pin click, coordinate click)
    const mapSection = page.locator("#radar-map-section");
    await expect(mapSection).toBeVisible();

    const plumeBtn = mapSection.getByRole("button", { name: "PM2.5 Plume" });
    const windBtn = mapSection.getByRole("button", { name: "Wind Vectors" });
    const precipRadarBtn = mapSection.getByRole("button", {
      name: "Precipitation Radar",
    });
    const cloudsBtn = mapSection.getByRole("button", { name: "Clouds" });
    const tempBtn = mapSection.getByRole("button", { name: "Temperature" });
    const familyPinsBtn = mapSection.getByRole("button", { name: "Family Pins" });
    await expect(plumeBtn).toHaveAttribute("aria-pressed", "true");
    await plumeBtn.click();
    await expect(plumeBtn).toHaveAttribute("aria-pressed", "false");
    await plumeBtn.click();
    await expect(plumeBtn).toHaveAttribute("aria-pressed", "true");

    await windBtn.click();
    await expect(windBtn).toHaveAttribute("aria-pressed", "false");
    await windBtn.click();
    await familyPinsBtn.click();
    await expect(familyPinsBtn).toHaveAttribute("aria-pressed", "false");
    await familyPinsBtn.click();

    // Multi-layer MORE MAPS toggles, Legend Footer & Play/Pause timeline scrubber
    await cloudsBtn.click();
    await expect(cloudsBtn).toHaveAttribute("aria-pressed", "true");
    await tempBtn.click();
    await expect(tempBtn).toHaveAttribute("aria-pressed", "true");
    await precipRadarBtn.click();
    await expect(precipRadarBtn).toHaveAttribute("aria-pressed", "true");

    await expect(mapSection.getByText("Cloud %:")).toBeVisible();
    await expect(mapSection.getByText("Temp °C:")).toBeVisible();
    await expect(mapSection.getByText("Rain:")).toBeVisible();
    await expect(mapSection.getByText("PM2.5 µg/m³:")).toBeVisible();
    await expect(mapSection.getByText(/3×3 Regional Range/i)).toBeVisible();

    const forecastModePill = mapSection.getByRole("button", {
      name: "Forecast (Now .. +24h)",
    });
    const playBtn = mapSection.getByRole("button", {
      name: /Play .* playback/i,
    });
    if ((await playBtn.isDisabled()) && (await forecastModePill.isVisible())) {
      await forecastModePill.click();
    }
    await expect(playBtn).toBeEnabled();
    await playBtn.click();
    const pauseBtn = mapSection.getByRole("button", {
      name: /Pause .* playback/i,
    });
    await expect(pauseBtn).toBeVisible();
    await pauseBtn.click();
    await expect(playBtn).toBeVisible();
    await expect(
      mapSection.getByRole("slider", {
        name: /Scrub (Past Radar|Regional Forecast)/i,
      }),
    ).toBeVisible();

    if (!mapsConfigJson.interactiveGoogleMaps) {
      await mapSection.getByRole("button", { name: "Zoom in map" }).click();
      await expect(mapSection.getByText("1.5x")).toBeVisible();
      await mapSection.getByRole("button", { name: "Zoom out map" }).click();
      await expect(mapSection.getByText("1.0x")).toBeVisible();
    }

    // Pin click updates live city banner & telemetry
    const pinGroup = mapSection.getByRole("group", {
      name: /Quick station and family map pins/i,
    });
    const londonPinReq = page.waitForResponse((res) =>
      airQualityCityMatches(res.url(), "london"),
    );
    await pinGroup.getByRole("button", { name: "London" }).click();
    expect((await londonPinReq).ok()).toBe(true);
    await expect(
      page.getByRole("heading", { level: 2, name: /London, United Kingdom/i }),
    ).toBeVisible();

    // Return to New Delhi via map pin and test coordinate click on SVG if in Geo Explorer mode
    const delhiPinReq = page.waitForResponse((res) =>
      airQualityCityMatches(res.url(), "new delhi"),
    );
    await pinGroup.getByRole("button", { name: /New Delhi/i }).click();
    expect((await delhiPinReq).ok()).toBe(true);
    await expect(
      page.getByRole("heading", { level: 2, name: /New Delhi, India/i }),
    ).toBeVisible();

    if (!mapsConfigJson.interactiveGoogleMaps) {
      const mapSvg = mapSection.getByRole("img", {
        name: /Interactive global air quality and wind plume map/i,
      });
      const coordReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") &&
          res.url().includes("lat=") &&
          res.url().includes("lon="),
      );
      await mapSvg.click({ position: { x: 100, y: 240 } });
      expect((await coordReq).ok()).toBe(true);
      await expect(mapSection.getByText(/Sampled /i)).toBeVisible();
    }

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

      const toIndiaReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") &&
          res.url().includes("standard=INDIA_CPCB"),
      );
      await indiaCpcbBtn.click();
      expect((await toIndiaReq).ok()).toBe(true);
      await expect(indiaCpcbBtn).toHaveAttribute("aria-pressed", "true");
    } else {
      const toIndiaReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") &&
          res.url().includes("standard=INDIA_CPCB"),
      );
      await indiaCpcbBtn.click();
      expect((await toIndiaReq).ok()).toBe(true);
      await expect(indiaCpcbBtn).toHaveAttribute("aria-pressed", "true");
    }

    // Search a valid city
    const cityInput = page.getByLabel("Search city for live air quality");
    const checkCityBtn = header.getByRole("button", { name: /Check City/i });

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

      await createForm.getByLabel("City").fill("Salt Lake City");
      await createForm.getByLabel("Country").fill("United States");
      await createForm.getByLabel("Latitude").fill("40.7608");
      await createForm.getByLabel("Longitude").fill("-111.891");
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

    // Routine tab + "Mark Done & Log Impact" persisting directly to /api/logs
    await page.getByRole("tab", { name: "Low-Emission Daily Routine" }).click();
    await expect(
      page.getByText(/-%?\d+% PM2\.5|%\s*PM2\.5/i).first(),
    ).toBeVisible();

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

      // Verify remaining tabs
      await page.getByRole("tab", { name: "Indoor Air Quality Hacks" }).click();
      await expect(page.getByText(/Safety note:/i).first()).toBeVisible();

      await page.getByRole("tab", { name: "Sustainable Alternatives" }).click();
      await expect(page.getByText(/kg CO2e\/wk/i).first()).toBeVisible();

      await page.getByRole("tab", { name: "Community / RWA Advisory" }).click();
      await expect(
        page.getByText(/100-Home Neighborhood Carbon Reduction/i),
      ).toBeVisible();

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
    await expect(page.getByText(/Berkeley Earth/i).first()).toBeVisible();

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
    } finally {
      if (createdLogId) {
        const deleteRes = await request.delete(
          `/api/logs?id=${encodeURIComponent(createdLogId)}`,
        );
        expect(deleteRes.ok()).toBe(true);
      }
    }
  });

  test("6. /dashboard GenAI Assistant chat validation, grounded Q&A round-trip, telemetry, and auto-scroll", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    const chatInput = page.getByLabel(
      "Ask VayuGuard Assistant a question about air quality or smog protection",
    );
    const askButton = page.getByRole("button", { name: /Ask VayuGuard/i });
    await expect(askButton).toBeEnabled();

    // Empty/whitespace input triggers accessible validation alert without calling API
    await chatInput.fill("   ");
    await askButton.click();
    await expect(
      page.getByRole("alert").filter({ hasText: /Please type a question/i }),
    ).toBeVisible();

    // Valid grounded chat turn
    const q1 = "When is the safest 2-hour window to open windows today?";
    await chatInput.fill(q1);
    const chatPromise1 = page.waitForResponse(
      (res) => res.url().includes("/api/chat") && res.request().method() === "POST",
    );
    await askButton.click();
    expect((await chatPromise1).ok()).toBe(true);

    await expect(page.getByText(q1).first()).toBeVisible();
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
    const scrollCheck = await threadRegion.evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      scrollTop: el.scrollTop,
    }));
    expect(scrollCheck.scrollTop).toBeGreaterThanOrEqual(0);
    if (scrollCheck.scrollHeight > scrollCheck.clientHeight) {
      expect(scrollCheck.scrollTop).toBeGreaterThan(0);
    }
  });

  test("7. /dashboard accessibility toggles (High-Contrast & Simple Senior Mode) and full WCAG 2.1 AA AxeBuilder audits across all 3 themes", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();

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

    // Audit 2: High-Contrast Mode
    const highContrastBtn = page.getByRole("button", { name: "High-Contrast" });
    await highContrastBtn.click();
    await expect(highContrastBtn).toHaveAttribute("aria-pressed", "true");
    await runWcagAudit(page, "dashboard-high-contrast-mode");

    // Turn off High-Contrast and test Simple Senior Mode
    await highContrastBtn.click();
    await expect(highContrastBtn).toHaveAttribute("aria-pressed", "false");

    const seniorBtn = page.getByRole("button", { name: "Simple Senior Mode" });
    await seniorBtn.click();
    await expect(seniorBtn).toHaveAttribute("aria-pressed", "true");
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

    // Extended Forecast Section (MinuteCast 2h washout, Day & Night, 4-Period, 10-Day accordion)
    const extendedSection = page.locator("#extended-forecast-section");
    await expect(extendedSection).toBeVisible();
    await expect(
      extendedSection.getByRole("heading", {
        name: /Multi-Horizon Weather & Smog Forecast/i,
      }),
    ).toBeVisible();
    await expect(
      extendedSection.getByText(/Next-2h Washout & Precipitation Cast/i),
    ).toBeVisible();
    await expect(extendedSection.getByText(/15-min intervals/i)).toBeVisible();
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
      extendedSection.getByText(/10-Day Weather & 5-Day Air Quality Outlook/i),
    ).toBeVisible();
    await expect(extendedSection.getByText("AQ >5d N/A").first()).toBeVisible();

    const tenDayRows = extendedSection.locator(
      "button[aria-controls^='daily-panel-']",
    );
    expect(await tenDayRows.count()).toBeGreaterThanOrEqual(6);

    await tenDayRows.first().click();
    await expect(tenDayRows.first()).toHaveAttribute("aria-expanded", "true");
    await expect(extendedSection.getByText("RealFeel Hi / Lo")).toBeVisible();
    await expect(extendedSection.getByText("Air Quality Window")).toBeVisible();

    await tenDayRows.nth(5).click();
    await expect(tenDayRows.nth(5)).toHaveAttribute("aria-expanded", "true");
    await expect(
      extendedSection.locator("[id^='daily-panel-']").getByText("AQ >5d N/A"),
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

  test("9. /dashboard Cmd+K Command Palette opens, navigates sections, switches benchmark city, and closes on Escape", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    const openPaletteBtn = page.getByRole("button", {
      name: /Open command palette/i,
    });
    await expect(openPaletteBtn).toBeVisible();
    await openPaletteBtn.click();

    const paletteDialog = page.getByRole("dialog", {
      name: "Quick command palette",
    });
    await expect(paletteDialog).toBeVisible();

    // Closes on Escape
    await page.keyboard.press("Escape");
    await expect(paletteDialog).not.toBeVisible();

    // Navigates to section
    await openPaletteBtn.click();
    await expect(paletteDialog).toBeVisible();
    const filterInput = paletteDialog.getByLabel(
      "Filter workspace sections, cities, and commands",
    );
    await filterInput.fill("washout");
    await paletteDialog
      .getByRole("button", {
        name: /2h Washout, Day\/Night & 10-Day Forecast/i,
      })
      .click();
    await expect(paletteDialog).not.toBeVisible();

    // Switches benchmark city via Command Palette
    await openPaletteBtn.click();
    await expect(paletteDialog).toBeVisible();
    await filterInput.fill("London");
    const londonSwitchReq = page.waitForResponse((res) =>
      airQualityCityMatches(res.url(), "london"),
    );
    await paletteDialog
      .getByRole("button", { name: /Switch city to London/i })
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
      await expect(page.getByText(/WHO 24h limit/i).first()).toBeVisible();
      await assertZeroOverflow(`${vp.name}-landing-default`);
      await runWcagAudit(page, `${vp.name}-landing-default`);

      // Dashboard (/dashboard) Default, High-Contrast & Simple Senior overflow & WCAG audits
      await page.goto("/dashboard");
      await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();
      await expect(page.locator("#extended-forecast-section")).toBeVisible();
      await expect(page.locator("#astronomy-health-section")).toBeVisible();

      await assertZeroOverflow(`${vp.name}-dashboard-default`);
      await runWcagAudit(page, `${vp.name}-dashboard-default`);

      const highContrastBtn = page.getByRole("button", { name: "High-Contrast" });
      await highContrastBtn.click();
      await expect(highContrastBtn).toHaveAttribute("aria-pressed", "true");
      await assertZeroOverflow(`${vp.name}-dashboard-high-contrast`);
      await runWcagAudit(page, `${vp.name}-dashboard-high-contrast`);

      await highContrastBtn.click();
      await expect(highContrastBtn).toHaveAttribute("aria-pressed", "false");

      const seniorBtn = page.getByRole("button", { name: "Simple Senior Mode" });
      await seniorBtn.click();
      await expect(seniorBtn).toHaveAttribute("aria-pressed", "true");
      await assertZeroOverflow(`${vp.name}-dashboard-simple-senior`);
      await runWcagAudit(page, `${vp.name}-dashboard-simple-senior`);

      // Reset Simple Senior Mode so next viewport iteration starts cleanly
      await seniorBtn.click();
      await expect(seniorBtn).toHaveAttribute("aria-pressed", "false");
    }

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
