import { test, expect } from "@playwright/test";

for (const gateway of ["midtrans", "ipaymu"])
  for (const state of ["active", "pending"])
    test(`duplicate ${state} domain offers ${gateway} continuation on mobile`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 950 });
      const reference = "10000000-0000-4000-8000-000000000001";
      await page.route("**/api/submissions", (route) =>
        route.fulfill({
          json: {
            code: "BRAND_EXISTS",
            message: "Brand ini sudah ada di PalingAtas.",
            brand: {
              id: reference,
              name: "Original Brand",
              slug: "awan-kertas",
              tagline: "Original tagline",
              category_id: reference,
              category_name: "Food & Beverage",
              status: state === "active" ? "active" : "pending_payment",
              total_spend: state === "active" ? 25000 : 0,
              rank: state === "active" ? 5 : null,
              logo_path: null,
            },
          },
        }),
      );
      const checkout =
        gateway === "ipaymu"
          ? "https://sandbox.ipaymu.com/payment/contribution-test"
          : "https://app.sandbox.midtrans.com/snap/contribution-test";
      await page.route("**/api/payments", (route) => {
        expect(route.request().postDataJSON()).toMatchObject({
          brand_id: reference,
          amount: 10000,
          contact_email: "",
        });
        expect(route.request().postDataJSON()).not.toHaveProperty("name");
        return route.fulfill({ json: { url: checkout, reference } });
      });
      // Hosted-provider navigation fixture; no real charge is created by this UI test.
      await page.route(checkout, (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<h1>Hosted checkout fixture</h1>",
        }),
      );
      await page.goto("/submit");
      await page
        .getByLabel("Nama brand", { exact: true })
        .fill("Different submitted name");
      await page
        .getByLabel("Website", { exact: true })
        .fill("https://duplicate.example.com");
      await page
        .getByLabel("Tagline", { exact: true })
        .fill("A different tagline");
      await page
        .getByLabel("Deskripsi singkat")
        .fill("A valid brand submission description.");
      await page
        .getByLabel("Kategori utama")
        .selectOption({ label: "Food & Beverage" });
      await expect(page.getByLabel("Email kontak")).not.toHaveAttribute(
        "required",
        "",
      );
      await page.getByLabel("Logo brand").setInputFiles({
        name: "logo.png",
        mimeType: "image/png",
        buffer: Buffer.from("intercepted upload fixture"),
      });
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "BAYAR & MULAI MENDAKI" }).click();
      await expect(page.getByLabel("Brand yang dipromosikan")).toContainText(
        "Original Brand",
      );
      await expect(page.getByLabel("Nama brand", { exact: true })).toHaveCount(
        0,
      );
      await expect(
        page.getByRole("button", { name: "BAYAR & LANJUT MENDAKI" }),
      ).toBeVisible();
      if (state === "active")
        await expect(page.getByLabel("Brand yang dipromosikan")).toContainText(
          "#5 Overall",
        );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page
        .getByRole("button", { name: "BAYAR & LANJUT MENDAKI" })
        .click();
      await expect(page).toHaveURL(checkout);
    });
test("guest top-up keeps the selected amount without profile editing", async ({
  page,
}) => {
  await page.goto("/brand/awan-kertas/bid?amount=50000");
  await expect(
    page.getByLabel("Promotional Spend / Bid Amount (rupiah)"),
  ).toHaveValue("50000");
  await expect(page.getByLabel("Nama brand", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Email kontak")).toBeVisible();
  await page.goto("/brand/awan-kertas/bid?amount=9999");
  await expect(
    page.getByLabel("Promotional Spend / Bid Amount (rupiah)"),
  ).toHaveValue("10000");
});
test("visitor understands the product, category navigation and brand profile", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /SIAPA YANG/ })).toBeVisible();
  await expect(page.getByText(/DATA BRAND FIKTIF/)).toBeVisible();
  await page
    .locator(".category-grid")
    .getByRole("link", { name: /AI & Technology/ })
    .first()
    .click();
  await expect(page).toHaveURL(/category\/ai-technology/);
  await expect(
    page.getByRole("heading", { name: "AI & Technology", exact: true }),
  ).toBeVisible();
  await page.goto("/brand/awan-kertas");
  await expect(
    page.getByRole("heading", { name: "Awan Kertas", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Kunjungi Awan Kertas" }),
  ).toHaveAttribute("href", "/go/awan-kertas");
});
test("Today empty state and search preserve public ranks", async ({ page }) => {
  await page.goto("/?mode=today");
  await expect(
    page.getByRole("heading", { name: "Puncaknya masih kosong." }),
  ).toBeVisible();
  await page.goto("/leaderboard?q=Kursor");
  await expect(page.getByText("#29", { exact: true })).toBeVisible();
});
for (const width of [375, 390, 430, 768, 1280])
  test(`mountain and navigation fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /SIAPA YANG/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    const boxes = await page
      .locator(".mountain-marker summary:visible")
      .evaluateAll((nodes) =>
        nodes.map((n) => {
          const r = n.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        }),
      );
    expect(boxes.length).toBe(width <= 850 ? 9 : 24);
    if (width <= 600) {
      const searchBox = await page
        .getByLabel("Cari Brand atau domain", { exact: true })
        .boundingBox();
      expect(searchBox!.width).toBeGreaterThan(200);
    }
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].h).toBeGreaterThanOrEqual(44);
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        expect(
          a.x + a.w <= b.x ||
            b.x + b.w <= a.x ||
            a.y + a.h <= b.y ||
            b.y + b.h <= a.y,
        ).toBe(true);
      }
    }
    await page.locator(".marker-2 summary").click();
    const popup = page.locator(".marker-2 .marker-popover");
    await expect(popup).toBeVisible();
    const bounds = await popup.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await page.locator(".marker-2 summary").click();
    await page.screenshot({
      path: `.local-qa/home-${width}.png`,
      fullPage: true,
    });
    if (width < 850) {
      await page.getByLabel("Buka navigasi").click();
      await page
        .locator(".mobile-menu")
        .getByRole("link", { name: "Leaderboard", exact: true })
        .click();
      await expect(page).toHaveURL(/leaderboard/);
    }
    await page.screenshot({
      path: `.local-qa/viewport-${width}.png`,
      fullPage: true,
    });
  });
test("submission is public; admin still requires authentication", async ({
  page,
  request,
}) => {
  await page.goto("/submit");
  await expect(page).toHaveURL(/\/submit$/);
  await expect(page.getByLabel("Nama brand", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "BAYAR & MULAI MENDAKI" }),
  ).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/auth\/login/);
  const response = await request.post("/api/payments/mock", {
    data: { order: "fake" },
  });
  expect([401, 403, 404]).toContain(response.status());
});
for (const width of [375, 768, 1280])
  test(`guest placement preview fits ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await page.goto("/submit");
    await page.getByLabel("Nama brand", { exact: true }).fill("Kopi Nusantara");
    await page
      .getByLabel("Tagline", { exact: true })
      .fill("Coffee for everyone");
    await page
      .getByLabel("Kategori utama")
      .selectOption({ label: "Food & Beverage" });
    await expect(page.getByLabel("Preview penempatan brand")).toContainText(
      "Kopi Nusantara",
    );
    await expect(page.getByLabel("Preview penempatan brand")).toContainText(
      /Estimasi #/,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `.local-qa/guest-preview-${width}.png`,
      fullPage: true,
    });
  });
