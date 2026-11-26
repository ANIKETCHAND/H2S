import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function waitForTransitions(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.allSettled(
      document.getAnimations().map((animation) => animation.finished),
    );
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

test.describe("VayuGuard Urban Air Quality Assistant E2E & Accessibility", () => {
  test("1. initial dashboard load, security headers, health check, and seeded household profile", async ({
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
      timestampIso: string;
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.database).toBe(true);

    const pageRes = await request.get("/");
    expect(pageRes.ok()).toBe(true);
    const headers = pageRes.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["content-security-policy"]).toContain("default-src 'self'");

    await page.goto("/");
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

    // Toggle 24-hour accessible hourly data table
    const tableToggle = page.getByRole("button", { name: /Show Hourly Data Table/i });
    await tableToggle.click();
    await expect(
      page.getByRole("table", { name: /24-hour hourly air quality/i }),
    ).toBeVisible();
  });

  test("1b. initial load runs impact simulator once without idle loop or aborted simulation fetches", async ({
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
        simulateEvents.push({ status: `failed:${req.failure()?.errorText ?? "unknown"}` });
      }
    });

    await page.goto("/");
    await expect(
      page.getByText(/Simulated Daily Exposure & Emissions Impact/i),
    ).toBeVisible();
    // Wait 700ms idle to confirm zero polling/looping or delayed aborts occur
    await page.waitForTimeout(700);

    expect(simulateEvents).toEqual([{ status: "200" }]);
  });

  test("2. live city search, AQI standard toggle (US EPA 2024 <-> India CPCB NAQI), and invalid city 404 alert", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();

    const usEpaBtn = page.getByRole("button", { name: "US EPA 2024" });
    const indiaCpcbBtn = page.getByRole("button", { name: "India CPCB NAQI" });
    await expect(usEpaBtn).toBeVisible();
    await expect(indiaCpcbBtn).toBeVisible();

    // Seeded New Delhi profile defaults to INDIA_CPCB; switch to US_EPA then back to INDIA_CPCB
    const currentIsIndia = (await indiaCpcbBtn.getAttribute("aria-pressed")) === "true";
    if (currentIsIndia) {
      const toUsReq = page.waitForResponse(
        (res) =>
          res.url().includes("/api/air-quality") && res.url().includes("standard=US_EPA"),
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
    const checkCityBtn = page.getByRole("button", { name: /Check City/i });

    await cityInput.fill("London");
    const validSearchPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/air-quality") &&
        res.url().toLowerCase().includes("london"),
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
        res.url().includes("/api/air-quality") && res.url().includes(invalidCity),
    );
    await checkCityBtn.click();
    const invalidRes = await invalidSearchPromise;
    expect(invalidRes.status()).toBe(404);
    await expect(page.getByRole("alert").first()).toBeVisible();
  });

  test("3. create new family profile and verify SQLite persistence across reload", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    const uniqueMemberName = `E2E-Tester-${Date.now()}`;

    await page.getByRole("button", { name: /New Family Profile/i }).click();
    const createForm = page.getByRole("form", { name: /Create new household profile/i });
    await expect(createForm).toBeVisible();

    await createForm.getByLabel("City").fill("Salt Lake City");
    await createForm.getByLabel("Country").fill("United States");
    await createForm.getByLabel("Latitude").fill("40.7608");
    await createForm.getByLabel("Longitude").fill("-111.891");
    await createForm.getByLabel("Member Name").first().fill(uniqueMemberName);
    await createForm.getByLabel("Sensitivity Group").first().selectOption("asthma_copd");

    const createProfilePromise = page.waitForResponse(
      (res) => res.url().includes("/api/profiles") && res.request().method() === "POST",
    );
    await createForm.getByRole("button", { name: /Create Household Profile/i }).click();
    const createRes = await createProfilePromise;
    expect(createRes.status()).toBe(201);
    const createdJson = (await createRes.json()) as { profile: { id: string } };
    const createdId = createdJson.profile.id;

    await expect(page.getByText(uniqueMemberName).first()).toBeVisible();

    // Reload page and confirm persistence from SQLite/LibSQL + singular pluralization
    await page.reload();
    await expect(page.getByText(uniqueMemberName).first()).toBeVisible();
    await expect(page.getByText(/\(1 member\)/i)).toBeVisible();

    // Clean up test profile
    const deleteRes = await request.delete(`/api/profiles/${encodeURIComponent(createdId)}`);
    expect(deleteRes.ok()).toBe(true);
  });

  test("4. generate personalized smog plan, switch tabs, and inspect GenAI Prompt Telemetry drawer", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText(/New Delhi, India/i).first()).toBeVisible();

    const generateBtn = page.getByRole("button", {
      name: /Generate Smog Action Plan/i,
    });
    await expect(generateBtn).toBeEnabled();

    const planPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/routines/generate") && res.request().method() === "POST",
    );
    await generateBtn.click();
    const planRes = await planPromise;
    expect(planRes.ok()).toBe(true);

    const tablist = page.getByRole("tablist", { name: /Smog action plan sections/i });
    await expect(tablist).toBeVisible();

    await page.getByRole("tab", { name: "Indoor Air Quality Hacks" }).click();
    await expect(page.getByText(/Safety note:/i).first()).toBeVisible();

    await page.getByRole("tab", { name: "Sustainable Alternatives" }).click();
    await expect(page.getByText(/kg CO2e\/wk/i).first()).toBeVisible();

    await page.getByRole("tab", { name: "Community / RWA Advisory" }).click();
    await expect(
      page.getByText(/100-Home Neighborhood Carbon Reduction/i),
    ).toBeVisible();

    await page.getByRole("tab", { name: "Low-Emission Daily Routine" }).click();
    await expect(page.getByText(/-%?\d+% PM2\.5|%\s*PM2\.5/i).first()).toBeVisible();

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
  });

  test("5. interactive Direct Impact Simulator toggles and persistent Community Tracker log", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    await expect(page.getByText(/Simulated Daily Exposure & Emissions Impact/i)).toBeVisible();

    // Capture initial indoor mitigated text before toggling
    const hepaSwitch = page.getByRole("switch", { name: /HEPA Air Purifier/i });
    const transitSwitch = page.getByRole("switch", {
      name: /Shift Commute to Transit\/EV/i,
    });
    const beforeCo2Text = await page
      .getByText("CO2e Saved", { exact: true })
      .locator("..")
      .innerText();

    const simPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/impact/simulate") && res.request().method() === "POST",
    );
    await transitSwitch.click();
    await hepaSwitch.click();
    const simRes = await simPromise;
    expect(simRes.ok()).toBe(true);

    await expect(transitSwitch).toHaveAttribute("aria-checked", "true");
    await expect(hepaSwitch).toHaveAttribute("aria-checked", "true");
    await expect(page.getByText(/Berkeley Earth/i).first()).toBeVisible();

    await expect
      .poll(async () =>
        page.getByText("CO2e Saved", { exact: true }).locator("..").innerText(),
      )
      .not.toBe(beforeCo2Text);

    // Log action to SQLite via /api/logs and verify across page reload
    const logPromise = page.waitForResponse(
      (res) => res.url().includes("/api/logs") && res.request().method() === "POST",
    );
    await page.getByRole("button", { name: /Log This Choice to Tracker/i }).click();
    const logRes = await logPromise;
    expect(logRes.status()).toBe(201);
    const logJson = (await logRes.json()) as {
      log: { id: string; title: string };
      summary: { totalActionsLogged: number };
    };

    await expect(page.getByRole("status").first()).toContainText(/Logged/i);

    await page.reload();
    await expect(page.getByText(logJson.log.title).first()).toBeVisible();
    await expect(
      page.getByText(new RegExp(`${logJson.summary.totalActionsLogged} actions`, "i")),
    ).toBeVisible();

    // Clean up test log
    const deleteRes = await request.delete(
      `/api/logs?id=${encodeURIComponent(logJson.log.id)}`,
    );
    expect(deleteRes.ok()).toBe(true);
  });

  test("6. GenAI Assistant chat empty-input validation and grounded Q&A round-trip", async ({
    page,
  }) => {
    await page.goto("/");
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
    const question = "When is the safest 2-hour window to open windows today?";
    await chatInput.fill(question);
    const chatPromise = page.waitForResponse(
      (res) => res.url().includes("/api/chat") && res.request().method() === "POST",
    );
    await askButton.click();
    const chatRes = await chatPromise;
    expect(chatRes.ok()).toBe(true);

    await expect(page.getByText(question).first()).toBeVisible();
    await expect(page.getByText(/Grounded metrics:/i).first()).toBeVisible();
  });

  test("7. accessibility toggles (High-Contrast & Simple Senior Mode) and full WCAG 2.1 AA AxeBuilder audit", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText(/WHO 2021 Guideline Exceedance/i)).toBeVisible();

    // Open hourly table & generate plan + open telemetry drawer so all interactive regions are audited
    await page.getByRole("button", { name: /Show Hourly Data Table/i }).click();
    const planPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/routines/generate") && res.request().method() === "POST",
    );
    await page.getByRole("button", { name: /Generate Smog Action Plan/i }).click();
    expect((await planPromise).ok()).toBe(true);
    await page.getByRole("button", { name: /Inspect GenAI Prompt & Grounding/i }).click();

    // Audit 1: Default Theme
    await runWcagAudit(page, "default-theme");

    // Audit 2: High-Contrast Mode
    const highContrastBtn = page.getByRole("button", { name: "High-Contrast" });
    await highContrastBtn.click();
    await expect(highContrastBtn).toHaveAttribute("aria-pressed", "true");
    await runWcagAudit(page, "high-contrast-mode");

    // Turn off High-Contrast and test Simple Senior Mode
    await highContrastBtn.click();
    await expect(highContrastBtn).toHaveAttribute("aria-pressed", "false");

    const seniorBtn = page.getByRole("button", { name: "Simple Senior Mode" });
    await seniorBtn.click();
    await expect(seniorBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Plain-Language Summary for Today:/i)).toBeVisible();
    await runWcagAudit(page, "simple-senior-mode");
  });
});
