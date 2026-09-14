import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

test("legacy submitted listing recovers through the public form without a duplicate", async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  test.skip(
    process.env.E2E_CONNECTED !== "true" &&
      process.env.E2E_GUEST_CLOUD !== "true",
    "Requires explicitly selected development Supabase.",
  );
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  if (
    process.env.E2E_GUEST_CLOUD !== "true" &&
    !["localhost", "127.0.0.1"].includes(new URL(url).hostname)
  )
    throw new Error("Remote Supabase requires development Cloud opt-in.");
  const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const id = crypto.randomUUID(),
    suffix = Date.now(),
    name = `Demo Legacy ${suffix}`,
    domain = `legacy-${suffix}.example.test`,
    email = `legacy-${suffix}@example.test`;
  let created = false;
  try {
    const { data: cat, error: catError } = await db
      .from("categories")
      .select("id")
      .eq("slug", "food-beverage")
      .single();
    expect(catError).toBeNull();
    const fixture = await db.from("brands").insert({
      id,
      slug: `legacy-${suffix}`,
      name,
      website_url: `https://${domain}`,
      normalized_domain: domain,
      tagline: "Original legacy tagline",
      description: "Development fixture for legacy lifecycle recovery.",
      category_id: cat!.id,
      status: "submitted",
      created_by: null,
    });
    expect(fixture.error).toBeNull();
    created = true;
    expect(
      (
        await db
          .from("brand_private")
          .insert({ brand_id: id, contact_email: email })
      ).error,
    ).toBeNull();
    await page.goto("/submit");
    await page
      .getByLabel("Nama brand", { exact: true })
      .fill("Do not overwrite legacy listing");
    await page
      .getByLabel("Website", { exact: true })
      .fill(`https://www.${domain}`);
    await page
      .getByLabel("Tagline", { exact: true })
      .fill("Replacement must be ignored");
    await page
      .getByLabel("Deskripsi singkat")
      .fill("Replacement description must be ignored on recovery.");
    await page
      .getByLabel("Kategori utama")
      .selectOption({ label: "Food & Beverage" });
    await expect(page.getByLabel("Email kontak")).toHaveValue("");
    const logo = await sharp({
      create: { width: 64, height: 64, channels: 3, background: "#dd4422" },
    })
      .png()
      .toBuffer();
    await page
      .getByLabel("Logo brand")
      .setInputFiles({ name: "test.png", mimeType: "image/png", buffer: logo });
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "BAYAR & MULAI MENDAKI" }).click();
    await expect(page.getByLabel("Brand yang dipromosikan")).toContainText(
      name,
    );
    await page.getByRole("button", { name: "BAYAR & LANJUT MENDAKI" }).click();
    await expect(page).toHaveURL(/\/payment\/[a-f0-9-]+$/);
    const b = await db
      .from("brands")
      .select("id,status,name,tagline,total_spend,created_by")
      .eq("normalized_domain", domain);
    expect(b.data).toEqual([
      {
        id,
        status: "pending_payment",
        name,
        tagline: "Original legacy tagline",
        total_spend: 0,
        created_by: null,
      },
    ]);
    expect(
      (await db.from("payments").select("id").eq("brand_id", id)).data,
    ).toHaveLength(1);
    expect(
      (
        await db
          .from("admin_audit_logs")
          .select("action")
          .eq("entity_id", id)
          .eq("action", "legacy_checkout_recovered")
      ).data,
    ).toHaveLength(1);
    expect(
      (await context.cookies()).some((c) => c.name.includes("auth-token")),
    ).toBe(false);
    await page
      .getByRole("button", { name: "DEV: Simulasikan pembayaran berhasil" })
      .click();
    await expect(
      page.getByRole("heading", { name: `🚀 ${name} naik!` }),
    ).toBeVisible();
    expect(
      (await db.from("brand_members").select("user_id").eq("brand_id", id))
        .data,
    ).toEqual([]);
  } finally {
    if (created) {
      expect(
        (
          await db
            .from("brands")
            .update({
              status: "suspended",
              suspended_at: new Date().toISOString(),
            })
            .eq("id", id)
        ).error,
      ).toBeNull();
      await db.from("admin_audit_logs").insert({
        action: "development_fixture_suspended",
        entity_type: "brand",
        entity_id: id,
        reason:
          "Legacy recovery browser test complete; financial history retained.",
      });
    }
  }
});
test("guest submission → pending → verified mock → mountain → guest top-up", async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(120000);
  test.skip(
    process.env.E2E_CONNECTED !== "true" &&
      process.env.E2E_GUEST_CLOUD !== "true",
    "Requires explicitly selected development Supabase.",
  );
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  if (
    process.env.E2E_GUEST_CLOUD !== "true" &&
    !["localhost", "127.0.0.1"].includes(new URL(url).hostname)
  )
    throw new Error(
      "Local test refuses remote Supabase without E2E_GUEST_CLOUD opt-in.",
    );
  const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const suffix = Date.now(),
    name = `Demo Guest ${suffix}`,
    email = `guest-${suffix}@example.test`;
  let brandId: string | undefined;
  const origin = "http://localhost:3317";
  try {
    await page.goto("/submit");
    await expect(page).toHaveURL(/\/submit$/);
    await page.getByLabel("Nama brand", { exact: true }).fill(name);
    await page
      .getByLabel("Website", { exact: true })
      .fill(`https://guest-${suffix}.example.com`);
    await page
      .getByLabel("Tagline", { exact: true })
      .fill("Brand fiktif uji checkout tamu");
    await page
      .getByLabel("Deskripsi singkat")
      .fill(
        "Fixture development untuk memvalidasi pembayaran tamu tanpa akun atau OTP.",
      );
    await page
      .getByLabel("Kategori utama")
      .selectOption({ label: "Food & Beverage" });
    await page.getByLabel("Email kontak").fill(email);
    const logo = await sharp({
      create: { width: 64, height: 64, channels: 3, background: "#d93727" },
    })
      .png()
      .toBuffer();
    await page
      .getByLabel("Logo brand")
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
    await page.getByRole("checkbox").check();
    await expect(page.getByLabel("Preview penempatan brand")).toContainText(
      /Estimasi #/,
    );
    await page.getByRole("button", { name: "BAYAR & MULAI MENDAKI" }).click();
    await expect(page).toHaveURL(/\/payment\/[a-f0-9-]+$/);
    const reference = page.url().split("/").pop()!;
    await expect(
      page.getByRole("heading", { name: "Menunggu konfirmasi pembayaran…" }),
    ).toBeVisible();
    const payment = await db
      .from("payments")
      .select("brand_id,amount,status,guest_session_hash")
      .eq("public_reference", reference)
      .single();
    expect(payment.error).toBeNull();
    brandId = payment.data!.brand_id;
    const pending = await db
      .from("brands")
      .select("status,total_spend,verification_status,created_by")
      .eq("id", brandId!)
      .single();
    expect(pending.data).toMatchObject({
      status: "pending_payment",
      total_spend: 0,
      verification_status: "unverified",
      created_by: null,
    });
    expect(
      (await db.from("all_time_leaderboard").select("id").eq("id", brandId!))
        .data,
    ).toEqual([]);
    expect(
      (await context.cookies()).some((c) => c.name.includes("auth-token")),
    ).toBe(false);
    const outsider = await browser.newContext();
    try {
      const status = await outsider.request.get(
        `${origin}/api/payment/${reference}`,
      );
      const publicData = await status.json();
      expect(JSON.stringify(publicData)).not.toContain(email);
      expect(JSON.stringify(publicData)).not.toContain(
        payment.data!.guest_session_hash,
      );
      expect(publicData.can_manage_payment).toBe(false);
      await outsider.request.post(`${origin}/api/guest/session`, {
        headers: { origin },
      });
      expect(
        (
          await outsider.request.post(`${origin}/api/payments/mock`, {
            headers: { origin },
            data: { reference },
          })
        ).status(),
      ).toBe(403);
      const category = await db
        .from("brands")
        .select("category_id,name,tagline,logo_path")
        .eq("id", brandId!)
        .single();
      const duplicate = await outsider.request.post(
        `${origin}/api/submissions`,
        {
          headers: { origin },
          multipart: {
            name: "Cannot overwrite original name",
            website: `https://www.guest-${suffix}.example.com`,
            tagline: "Cannot overwrite original tagline",
            description: "Another attempt must retain the same brand profile.",
            category_id: category.data!.category_id,
            contact_email: "different-contributor@gmail.com",
            amount: "25000",
            request_key: crypto.randomUUID(),
          },
        },
      );
      expect(duplicate.status()).toBe(200);
      expect(await duplicate.json()).toMatchObject({
        code: "BRAND_EXISTS",
        brand: { id: brandId, name },
      });
      const contribution = await outsider.request.post(
        origin + "/api/payments",
        {
          headers: { origin },
          data: {
            brand_id: brandId,
            amount: 25000,
            request_key: crypto.randomUUID(),
          },
        },
      );
      expect(contribution.status()).toBe(200);
      const ownPayment = await contribution.json();
      expect(ownPayment.reference).not.toBe(reference);
      const recovered = await (
        await outsider.request.get(
          origin + "/api/payment/" + ownPayment.reference,
        )
      ).json();
      expect(recovered.can_manage_payment).toBe(true);
      expect(recovered.mock).toBe(true);
      const original = await (
        await outsider.request.get(origin + "/api/payment/" + reference)
      ).json();
      expect(original.can_manage_payment).toBe(false);
      expect(JSON.stringify(recovered)).not.toContain(email);
      expect(
        (await db.from("payments").select("id").eq("brand_id", brandId!)).data,
      ).toHaveLength(2);
      expect(
        (
          await db
            .from("brand_members")
            .select("user_id")
            .eq("brand_id", brandId!)
        ).data,
      ).toEqual([]);
      expect(
        (
          await db
            .from("brands")
            .select("category_id,name,tagline,logo_path")
            .eq("id", brandId!)
            .single()
        ).data,
      ).toEqual(category.data);
    } finally {
      await outsider.close();
    }
    // A server settlement while the status page is open must be picked up by polling.
    const settled = await context.request.post("/api/payments/mock", {
      headers: { origin },
      data: { reference },
    });
    expect(settled.ok()).toBe(true);
    await expect(
      page.getByRole("heading", { name: `🚀 ${name} naik!` }),
    ).toBeVisible({ timeout: 15000 });
    expect(
      (
        await context.request.post("/api/payments/mock", {
          headers: { origin },
          data: { reference },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await db
          .from("brands")
          .select("total_spend")
          .eq("id", brandId!)
          .single()
      ).data?.total_spend,
    ).toBe(10000);
    const ranked = await db
      .from("all_time_leaderboard")
      .select("slug,rank,category_rank")
      .eq("id", brandId!)
      .single();
    expect(ranked.data?.rank).toBeGreaterThan(0);
    expect(ranked.data?.category_rank).toBeGreaterThan(0);
    expect(
      (
        await db
          .rpc("today_leaderboard")
          .select("spend")
          .eq("id", brandId!)
          .single()
      ).data?.spend,
    ).toBe(10000);
    await page.getByRole("link", { name: "LIHAT POSISI" }).click();
    await expect(page.locator(".climb-arrival")).toContainText(name);
    await page.goto(`/brand/${ranked.data!.slug}`);
    expect(await page.content()).not.toContain(email);
    await page.getByRole("link", { name: "LANJUT MENDAKI" }).click();
    await page
      .getByLabel("Email kontak")
      .fill(`contributor-${suffix}@gmail.com`);
    await page
      .getByLabel("Promotional Spend / Bid Amount (rupiah)")
      .fill("50000");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "BAYAR & LANJUT MENDAKI" }).click();
    await expect(page).toHaveURL(/\/payment\//);
    await page
      .getByRole("button", { name: "DEV: Simulasikan pembayaran berhasil" })
      .click();
    await expect(
      page.getByRole("heading", { name: `🚀 ${name} naik!` }),
    ).toBeVisible();
    expect(
      (
        await db
          .from("brands")
          .select("total_spend,name")
          .eq("id", brandId!)
          .single()
      ).data,
    ).toMatchObject({ name, total_spend: 60000 });
    expect(
      (
        await db
          .from("brand_members")
          .select("user_id")
          .eq("brand_id", brandId!)
      ).data,
    ).toEqual([]);
    await page.screenshot({
      path: ".local-qa/guest-payment-success.png",
      fullPage: true,
    });
  } finally {
    // Retain the development financial ledger. Hide only this uniquely named fixture.
    if (brandId) {
      const result = await db
        .from("brands")
        .update({ status: "suspended", suspended_at: new Date().toISOString() })
        .eq("id", brandId)
        .eq("name", name);
      expect(result.error).toBeNull();
      await db.from("admin_audit_logs").insert({
        action: "development_fixture_suspended",
        entity_type: "brand",
        entity_id: brandId,
        reason:
          "Guest checkout browser test completed; paid test ledger retained.",
      });
    }
  }
});
