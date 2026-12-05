import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, devices } from "../tools/staging-audit/node_modules/playwright/index.mjs";

const toolkit = process.env.TLC_NATIVE_TOOLKIT;
assert.ok(toolkit && resolve(toolkit) === toolkit, "Set TLC_NATIVE_TOOLKIT to the absolute verified Assignment 11 toolkit path");
const { openDatabase, openWebsite, profiles, sqlString, fixturePassword } =
  await import(pathToFileURL(join(toolkit, "native-harness.mjs")).href);
const db = await openDatabase();
const migration = "supabase/migrations/202612040002_local_staff_operations.sql";
const rollback = "supabase/rollback/202612040002_local_staff_operations.sql";
const artifacts = process.env.TLC_STAFF_ARTIFACTS ?? "/tmp/tlc-a12-staff";
assert.match(artifacts, /^\/(private\/)?tmp\/tlc-a12-[\w.-]+$/);
const orders = "/admin/test-orders";
const activity = "/admin/test-activity";
const forbidden = /member_id|request_key|request_hash|example\.invalid|notesForStaff|smartwaiver_participant_id/;
let website, browser, hostedMode;

function grant(permission, who = "staff") {
  return db.sql(`insert into prototype_private.staff_grants values (${sqlString(profiles[who].id)}, ${sqlString(permission)})`);
}

function assertPrivate(response) {
  const cache = response.headers()["cache-control"] ?? "";
  assert.match(cache, /\bprivate\b/);
  assert.match(cache, /\bno-store\b/);
  assert.doesNotMatch(cache, /\bpublic\b/);
}

try {
  const profileRegression = await readFile("supabase/tests/profile_access.sql", "utf8");
  // Separate synthetic UUIDs avoid colliding with the six Auth fixtures.
  await db.sql(profileRegression.replaceAll("00000000-0000-4000-8000-00000000000", "00000000-0000-4000-8000-00000000001"));
  await assert.rejects(db.sql(await readFile(migration, "utf8"), "postgres", "postgres"), /require the provisioned local/);
  await db.file(migration);
  console.log("PASS: existing profile security SQL and migration wrong-database guard");
  await assert.rejects(db.sql("set role authenticated; select * from prototype_private.staff_grants"), /permission denied/);
  await assert.rejects(db.sql("set role prototype_app; select * from prototype_private.staff_access_events"), /permission denied/);
  await assert.rejects(db.sql(`set role authenticated; select prototype_private.staff_read('${profiles.staff.id}', 'permissions', null, 0)`), /permission denied/);
  await assert.rejects(db.sql("select * from public.prototype_orders", "prototype_staff_app"), /permission denied/);
  await assert.rejects(db.sql("select * from prototype_private.staff_access_events", "prototype_staff_app"), /permission denied/);
  const hiddenRpc = await db.restCall("rpc/staff_read", "staff", { method: "POST", body: "{}" });
  assert.equal(hiddenRpc.status, 404);

  hostedMode = await openWebsite(db, { VERCEL: "1" });
  for (const path of [orders, orders + "/" + randomUUID(), activity]) {
    assert.equal((await fetch(hostedMode.origin + path, { redirect: "manual" })).status, 404);
  }
  await hostedMode.close();
  hostedMode = undefined;
  website = await openWebsite(db);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const origin = website.origin;

  async function contextFor(who, options = {}) {
    const context = await browser.newContext(options);
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    try {
      if (who) {
        const page = await context.newPage();
        await page.goto(origin + "/login");
        await page.getByRole("button", { name: "I am 21 or older" }).click();
        await page.getByLabel("Email", { exact: true }).fill(profiles[who].email);
        await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
        await Promise.all([
          page.waitForURL(url => url.pathname === "/account"),
          page.getByRole("button", { name: "Log in", exact: true }).click()
        ]);
        await page.close();
      }
      return context;
    } catch (error) {
      await context.close();
      throw error;
    }
  }

  const get = (context, path, options) => context.request.get(origin + path, { maxRedirects: 0, ...options });
  async function denied(context, path) {
    const response = await get(context, path);
    assert.equal(response.status(), 404);
    assert.doesNotMatch(await response.text(), /Find receipt|Opened test receipt|Grid Notebook/);
  }
  await grant("test_orders.read", "suspended");
  await grant("test_activity.read", "suspended");
  for (const who of [null, "pending", "active", "legacy", "other", "suspended", "staff"]) {
    const context = await contextFor(who);
    try {
      await denied(context, orders);
      await denied(context, orders + "/" + randomUUID());
      await denied(context, activity);
    } finally { await context.close(); }
  }
  console.log("PASS: hosted-mode, guest, pending, ordinary members, suspended and ungranted staff denied");

  await grant("test_activity.read");
  const desktop = await contextFor("staff", { viewport: { width: 1440, height: 960 } });
  await denied(desktop, orders);
  const initialActivity = await get(desktop, activity);
  assert.equal(initialActivity.status(), 200);
  assertPrivate(initialActivity);
  assert.match(await initialActivity.text(), /No test activity on this page/);
  await db.sql(`delete from prototype_private.staff_grants where actor = '${profiles.staff.id}'`);
  await denied(desktop, activity);
  await grant("test_orders.read");
  await denied(desktop, activity);
  const empty = await get(desktop, orders);
  assert.equal(empty.status(), 200);
  assertPrivate(empty);
  assert.match(await empty.text(), /No test orders yet/);

  const line = [{ productId: "tlcStagingFixture.notebook", variantId: "tlcStagingFixture.notebook:grid",
    title: "Grid Notebook", label: "Grid", quantity: 2, unitMinor: 600 }];
  const id = await db.sql(`select prototype_private.record_order('${profiles.active.id}', '${randomUUID()}',
    '${"a".repeat(64)}', ${sqlString(JSON.stringify(line))}::jsonb)`, "prototype_app");
  assert.match(id, /^[a-f0-9-]{36}$/);
  const own = await db.restCall("prototype_orders?select=id", "active");
  assert.deepEqual(await own.json(), [{ id }]);
  const staffRows = await db.restCall("prototype_orders?select=id", "staff");
  assert.deepEqual(await staffRows.json(), []);
  const staffLines = await db.restCall("prototype_order_lines?select=order_id", "staff");
  assert.deepEqual(await staffLines.json(), []);

  const detail = orders + "/" + id;
  for (const path of [orders, orders + "?reference=" + id, detail]) {
    for (const headers of [{}, { RSC: "1" }]) {
      const response = await get(desktop, path, { headers });
      assert.equal(response.status(), 200);
      assertPrivate(response);
      const payload = await response.text();
      assert.ok(payload.includes("$12.00"));
      assert.doesNotMatch(payload, forbidden);
      if (path === detail) assert.ok(payload.includes("$6.00"), "Receipt must show the recorded unit price");
    }
  }
  await denied(desktop, orders + "/malformed");
  await denied(desktop, orders + "/" + randomUUID());
  const unknown = await get(desktop, orders + "?reference=" + randomUUID());
  assert.match(await unknown.text(), /No matching receipt/);
  const malformed = await get(desktop, orders + "?reference=malformed");
  assert.match(await malformed.text(), /Enter a full order reference/);

  await grant("test_activity.read");
  const activityResponse = await get(desktop, activity);
  assertPrivate(activityResponse);
  const activityPayload = await activityResponse.text();
  assert.match(activityPayload, /Opened test receipt/);
  assert.doesNotMatch(activityPayload, forbidden);
  assert.ok(Number(await db.sql("select count(*) from prototype_private.staff_access_events")) > 0);
  await mkdir(artifacts, { recursive: true, mode: 0o700 });
  const page = await desktop.newPage();
  await page.goto(origin + "/admin");
  assert.equal(await page.getByRole("link", { name: "Test Orders" }).count(), 1);
  assert.equal(await page.getByRole("link", { name: "Test Activity" }).count(), 1);
  await page.screenshot({ path: join(artifacts, "desktop-dashboard.png"), fullPage: true });
  await page.goto(origin + orders);
  await page.getByRole("table").waitFor();
  await page.screenshot({ path: join(artifacts, "desktop-orders.png"), fullPage: true });
  const mobile = await contextFor("staff", devices["iPhone 13"]);
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(origin + orders);
  await mobilePage.getByRole("link", { name: "Open receipt " + id }).filter({ visible: true }).click();
  await mobilePage.getByRole("heading", { name: "Test receipt" }).waitFor();
  await mobilePage.getByText(/\$6\.00 each/).waitFor();
  assert.ok(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await mobilePage.screenshot({ path: join(artifacts, "mobile-receipt.png"), fullPage: true });
  await mobile.close();

  const moreKeys = Array.from({ length: 21 }, () => randomUUID());
  for (const key of moreKeys) {
    await db.sql(`select prototype_private.record_order('${profiles.active.id}', '${key}',
      '${"a".repeat(64)}', ${sqlString(JSON.stringify(line))}::jsonb)`, "prototype_app");
  }
  await page.goto(origin + orders);
  assert.equal(await page.getByRole("table").locator("tbody tr").count(), 20);
  await page.getByRole("link", { name: "Next", exact: true }).click();
  await page.waitForURL(url => url.searchParams.get("page") === "1");
  assert.equal(await page.getByRole("table").locator("tbody tr").count(), 2);
  assert.equal(await page.getByRole("link", { name: "Previous", exact: true }).count(), 1);
  console.log("PASS: independent permissions, owner RLS, minimal HTML/RSC projection, cache controls, empty states, pagination, desktop and mobile");

  await db.sql(`delete from prototype_private.staff_grants where actor = '${profiles.staff.id}' and permission = 'test_orders.read'`);
  await denied(desktop, detail);
  assert.equal((await get(desktop, activity)).status(), 200);
  await grant("test_orders.read");
  for (const mutation of ["role = 'member_active'", "approval = 'suspended'"]) {
    await db.sql(`update public.profiles set ${mutation} where id = '${profiles.staff.id}'`);
    await denied(desktop, detail);
    await denied(desktop, activity);
    await db.sql(`update public.profiles set role = 'staff', approval = 'approved' where id = '${profiles.staff.id}'`);
    assert.equal((await get(desktop, detail)).status(), 200);
  }

  const beforeFailure = await db.sql("select count(*) from prototype_private.staff_access_events");
  await db.sql("revoke insert (actor, action, outcome, receipt_id) on prototype_private.staff_access_events from prototype_staff_reader");
  for (const path of [orders, detail, activity]) {
    const response = await get(desktop, path);
    assertPrivate(response);
    const body = await response.text();
    assert.match(body, /temporarily unavailable/);
    assert.doesNotMatch(body, /Grid Notebook|Opened test receipt|\$12\.00/);
  }
  assert.equal(await db.sql("select count(*) from prototype_private.staff_access_events"), beforeFailure);
  await desktop.close();
  await db.file(rollback);
  assert.equal(await db.sql("select to_regrole('prototype_staff_reader') is null and to_regrole('prototype_staff_app') is null and to_regclass('prototype_private.staff_grants') is null and to_regclass('prototype_private.staff_access_events') is null"), "t");
  assert.deepEqual(await (await db.restCall("prototype_orders?select=id&id=eq." + id, "active")).json(), [{ id }]);
  console.log("PASS: same-session revocation, demotion, suspension, audit failure and rollback preserving owner receipts");
} finally {
  await browser?.close();
  await website?.close();
  await hostedMode?.close();
  await db.close();
}
