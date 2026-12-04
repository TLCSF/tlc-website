// Run against a fresh local Next.js production build. All Auth and profile
// requests go to a loopback stub; no hosted fixture or integration is used.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, devices } from "../tools/staging-audit/node_modules/playwright/index.mjs";

const catalog = process.argv.includes("--catalog");
const profiles = {
  pending: { role: "member_pending", approval: "pending", waiver: "not_started", label: "Pending member" },
  active: { role: "member_active", approval: "approved", waiver: "completed", label: "Active member" },
  legacy: { role: "member_active", approval: "approved", waiver: "legacy_verified", label: "Active member" },
  staff: { role: "staff", approval: "approved", waiver: "completed", label: "Staff" },
  suspended: { role: "staff", approval: "suspended", waiver: "completed", label: "Staff" }
};
const email = (name) => `${name}@example.invalid`;
const json = (response, status, body) => {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
};
const now = () => Math.floor(Date.now() / 1000);
const segment = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");
function user(name) {
  return { id: name, email: email(name), aud: "authenticated", role: "authenticated",
    app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
}
function session(name, expiresIn) {
  return {
    access_token: [
      segment({ alg: "HS256", typ: "JWT" }),
      segment({ sub: name, exp: now() + expiresIn, role: "authenticated" }),
      "synthetic-signature"
    ].join("."),
    refresh_token: name, expires_in: expiresIn, expires_at: now() + expiresIn,
    token_type: "bearer", user: user(name)
  };
}

const rejected = [];
const requests = [];
let refreshCount = 0;
let catalogReads = 0;
const auth = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  requests.push(url.pathname);
  if (catalog && url.pathname === "/catalog-fixture-counter") {
    catalogReads++;
    return json(response, 200, {});
  }
  try {
    if (url.pathname === "/auth/v1/token" && request.method === "POST") {
      let text = "";
      for await (const part of request) text += part;
      const body = JSON.parse(text);
      if (url.searchParams.get("grant_type") === "refresh_token" && Object.hasOwn(profiles, body.refresh_token)) {
        refreshCount++;
        return json(response, 200, session(body.refresh_token, 3600));
      }
      const name = body.email?.split("@")[0];
      if (Object.hasOwn(profiles, name) && body.password === "fixture-only") {
        return json(response, 200, session(name, 30));
      }
      return json(response, 400, { message: "Invalid login credentials" });
    }

    if (url.pathname === "/auth/v1/logout") {
      response.writeHead(204).end();
      return;
    }
    const authHeader = request.headers.authorization;
    const part = authHeader?.split(".")[1];
    const name = part ? JSON.parse(Buffer.from(part, "base64url").toString()).sub : "";
    if (!Object.hasOwn(profiles, name)) return json(response, 401, { message: "Fixture session required" });
    const profile = profiles[name];
    const allowedStaff = profile.role === "staff" && profile.approval === "approved";
    if (url.pathname === "/auth/v1/user") return json(response, 200, user(name));
    if (url.pathname === "/rest/v1/rpc/can_lookup_members") return json(response, 200, allowedStaff);
    if (url.pathname === "/rest/v1/profiles") {
      if (url.searchParams.get("id") === `eq.${name}`) {
        return json(response, 200, [{ id: name, email: email(name), ...profile }]);
      }
      if (allowedStaff && url.searchParams.get("or")?.includes(email("active"))) {
        return json(response, 200, [{ ...profiles.active, email: email("active"), first_name: "Synthetic", last_name: "Member" }]);
      }
      return json(response, 200, []);
    }
    rejected.push(url.pathname);
    return json(response, 404, { message: "Unexpected fixture request" });
  } catch {
    rejected.push(url.pathname);
    return json(response, 500, { message: "Fixture request failed" });
  }
});
auth.listen(0, "127.0.0.1");
await once(auth, "listening");
const portProbe = createServer();
portProbe.listen(0, "127.0.0.1");
await once(portProbe, "listening");
const port = portProbe.address().port;
await new Promise((resolve) => portProbe.close(resolve));
const origin = `http://localhost:${port}`;
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "localhost", "--port", String(port)], {
  env: {
    PATH: process.env.PATH,
    NEXT_TELEMETRY_DISABLED: "1",
    MENU_OPEN_FOR_CLIENT_REVIEW: "false",
    NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${auth.address().port}`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-key",
    ...(catalog ? {
      NEXT_PUBLIC_SANITY_PROJECT_ID: "rlq7se1n",
      NEXT_PUBLIC_SANITY_DATASET: "staging",
      SANITY_API_READ_TOKEN: "synthetic-viewer",
      TLC_CATALOG_FIXTURE_COUNTER: `http://127.0.0.1:${auth.address().port}/catalog-fixture-counter`,
      NODE_OPTIONS: "--import=" + new URL("./assignment10-sanity-stub.mjs", import.meta.url).href
    } : {})
  },
  stdio: ["ignore", "pipe", "pipe"]
});
next.stdout.resume();
next.stderr.resume();
const stopped = once(next, "exit");
let browser;
try {
  for (let n = 0; !await fetch(origin).then((r) => r.ok).catch(() => false); n++) {
    assert.ok(n < 100, "Next.js did not start");
    await delay(100);
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const options of [{ viewport: { width: 1440, height: 900 } }, devices["iPhone 13"]]) {
    for (const name of ["pending", "active", "legacy", "staff", "suspended"]) {
      const context = await browser.newContext(options);
      try {
        await context.route("**/*", (route) => new URL(route.request().url()).origin === origin
          ? route.continue() : route.abort());
        const page = await context.newPage();
        await page.goto(origin + "/login");
        await page.getByRole("button", { name: "I am 21 or older" }).click();
        await page.getByLabel("Email", { exact: true }).fill(email(name));
        await page.getByLabel("Password", { exact: true }).fill("fixture-only");
        const [login] = await Promise.all([
          page.waitForResponse((r) => r.url() === origin + "/auth/login" && r.request().method() === "POST", { timeout: 8000 }),
          page.getByRole("button", { name: "Log in", exact: true }).click()
        ]);
        const destination = new URL(login.headers().location ?? "/", origin);
        assert.equal(destination.pathname, "/account",
          `Login returned ${login.status()} and ${destination.searchParams.get("code") ?? "no error code"}`);
        try {
          await page.waitForURL((url) => url.pathname === "/account", { timeout: 8000 });
        } catch {
          const final = new URL(page.url());
          assert.fail(`Fixture ${name} did not reach Account after login. Login host: ${destination.hostname}; final host/path: ${final.hostname}${final.pathname}; session cookies: ${(await context.cookies(origin)).filter((c) => c.name.startsWith("sb-")).length}; fixture endpoints: ${[...new Set(requests)].join(", ")}`);
        }
        assert.equal(await page.getByText(profiles[name].label, { exact: true }).count(), 1);
        const authCookies = (await context.cookies(origin)).filter(({ name }) => name.startsWith("sb-"));
        assert.ok(authCookies.length > 0);
        assert.ok(authCookies.every(({ path, sameSite }) => path === "/" && sameSite === "Lax"));
        assert.equal(await page.getByRole("link", { name: "Member Search" }).count(), name === "staff" ? 1 : 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await page.reload();
        assert.ok((await page.locator("body").innerText()).includes(email(name)));
        const readsBefore = catalogReads;
        const menu = await page.goto(origin + "/menu");
        if (["pending", "suspended"].includes(name)) {
          assert.equal(await page.getByRole("link", { name: "View Account Status" }).getAttribute("href"), "/account");
          assert.equal(await page.getByRole("link", { name: "Member Login" }).count(), 0);
        } else if (catalog) {
          assert.equal(await page.getByRole("heading", { name: "Fixture Stationery Notebook" }).count(), 1);
          assert.equal(await page.getByText("Unavailable", { exact: true }).count(), 1);
          assert.equal(await page.getByText("$6.25", { exact: true }).count(), 1);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        } else {
          assert.equal(await page.getByRole("heading", { name: "The menu is temporarily unavailable" }).count(), 1);
          assert.equal(await page.locator("article").count(), 0);
        }
        if (catalog) {
          const permitted = !["pending", "suspended"].includes(name);
          const rsc = await context.request.get(origin + "/menu?_rsc=fixture", { headers: { RSC: "1" } });
          assert.match(rsc.headers()["content-type"], /text\/x-component/);
          for (const response of [menu, rsc]) {
            assert.match(response.headers()["cache-control"], /\bprivate\b/);
            assert.match(response.headers()["cache-control"], /\bno-store\b/);
          }
          for (const body of [await page.content(), await rsc.text()]) {
            assert.equal(body.includes("Fixture Stationery Notebook"), permitted);
            assert.doesNotMatch(body, /Fixture Hidden Bookmark|Fixture private staff field|DEMO-SKU-PRIVATE|synthetic-viewer/);
          }
          assert.equal(catalogReads - readsBefore, permitted ? 2 : 0);
          const studio = await context.request.get(origin + "/studio", { maxRedirects: 0 });
          if (name === "staff") {
            assert.equal(studio.status(), 200);
            assert.doesNotMatch(await studio.text(), /synthetic-viewer/);
          } else {
            assert.equal(studio.status(), 307);
            assert.equal(new URL(studio.headers().location, origin).pathname, "/account");
          }
        }
        await page.goto(origin + "/admin/members?q=" + encodeURIComponent(email("active")));
        if (name === "staff") {
          assert.equal(await page.getByRole("cell", { name: email("active") }).count(), 1);
          profiles.staff.role = "member_active";
          try {
            await page.reload();
            assert.equal(new URL(page.url()).pathname, "/account");
            assert.equal(await page.getByRole("link", { name: "Member Search" }).count(), 0);
            if (catalog) {
              const studio = await context.request.get(origin + "/studio", { maxRedirects: 0 });
              assert.equal(studio.status(), 307);
            }
          } finally { profiles.staff.role = "staff"; }
        } else {
          assert.equal(new URL(page.url()).pathname, "/account");
          assert.equal(await page.getByRole("cell", { name: email("active") }).count(), 0);
        }
        const logout = await context.request.post(origin + "/auth/logout", { maxRedirects: 0 });
        assert.equal(logout.status(), 303);
        await page.goto(origin + "/account");
        assert.equal(new URL(page.url()).pathname, "/login");
      } finally {
        await context.close();
      }
    }
  }
  if (catalog) console.log("PASS: catalog HTML/RSC projections and private caching, desktop and mobile merchandise, and approved-only Studio access.");
  assert.ok(refreshCount >= 10, "Short-lived fixture sessions should be refreshed");
  assert.deepEqual(rejected, []);
  console.log("PASS: desktop and mobile synthetic sign-in, cookie refresh and scope, role labels, pending action, staff access and immediate revocation, menu authorization, and logout.");
} finally {
  await browser?.close();
  next.kill();
  await stopped;
  await new Promise((resolve) => auth.close(resolve));
}
