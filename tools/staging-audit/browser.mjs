import { chromium, devices } from "playwright";
import { origin, roles, email, products, protectedPaths, isStagingDestination, findings, secretPattern } from "./core.mjs";
import assert from "node:assert/strict";
import { assertDisabledResponse, disabledPaths } from "./prototype-disabled.mjs";
import { openAttendedChrome } from "./attended-chrome.mjs";

const permitMenu = new Set(["active", "legacy", "other", "staff"]);
const otherEmail = email("other");
const cleanPath = (url) => new URL(url).pathname;
const assertPayload = (body, role, options) => {
  const markers = findings(body, role, options);
  if (markers.length) throw new BrowserFinding(markers.join(", "));
};

export class BrowserFinding extends Error {
  constructor(detail) {
    super("Staging browser assertion failed");
    this.auditDetail = detail;
  }
}

export async function acknowledgeAgeGate(page) {
  // Fresh contexts must wait for the hydrated dialog. A visibility probe immediately
  // after navigation can miss it before the app's effect opens the overlay.
  const confirmed = await page.evaluate(() => localStorage.getItem("tlc-age-verified") === "true");
  if (confirmed) return;
  const button = page.getByRole("button", { name: "I am 21 or older" });
  await button.click({ timeout: 12_000 });
  await button.waitFor({ state: "hidden", timeout: 12_000 });
}

const loginCodes = new Set(["login_invalid_credentials", "login_email_not_confirmed",
  "login_service_unavailable", "login_auth_network", "login_rate_limited", "login_unknown",
  "login_missing_fields"]);
const expectedBlocked = (url, resourceType) =>
  url.origin === "https://use.typekit.net" && url.pathname === "/cdo5pyx.css" &&
  resourceType === "stylesheet";

export async function browserAudit(check, password, loginMode, memberUsability = false, catalogFixtures = false, prototypeDisabled = false, staffRoutes = []) {
  const attended = loginMode === "regular-chrome" ? await openAttendedChrome() : null;
  const browser = attended?.browser ?? await chromium.launch({ channel: "chrome", headless: false });
  let state;
  try {
    if (!attended) {
      const gate = await browser.newContext({ acceptDownloads: false, serviceWorkers: "block" });
      const gatePage = await gate.newPage();
      process.stderr.write("In the audit Chrome window, choose Continue with Email and use a verified email on your existing Vercel account. An already-linked GitHub login or existing passkey also works. Complete Vercel sign-in privately.\n");
      await gatePage.goto(origin + "/login", { waitUntil: "domcontentloaded" });
      await gatePage.getByRole("heading", { name: "Member Login" }).waitFor({ timeout: 240_000 });
      await acknowledgeAgeGate(gatePage);
      state = await gate.storageState();
      // Only gate state from the newly created audit browser is reused in memory.
      state.cookies = state.cookies.filter((c) => c.domain.replace(/^\./, "") === new URL(origin).hostname);
      state.origins = state.origins.filter((o) => o.origin === origin);
      await gate.close();
    }
    const hosts = new Set();
    const blocked = new Set();
    const optionalBlocked = new Set();
    const discovered = new Set();
    const scanned = new Set();
    const flagged = new Set();

    for (const [viewport, options] of [["desktop", { viewport: { width: 1440, height: 900 } }],
      ["mobile emulation", devices["iPhone 13"]]]) {
      for (const role of [null, ...roles]) {
        await check(`Browser / ${viewport} / ${role ?? "guest"}`, async () => {
          const context = attended?.context ??
            await browser.newContext({ ...options, storageState: state, acceptDownloads: false, serviceWorkers: "block" });
          let testPage;
          let phase = "browser context";
          const pending = new Set();
          const intercept = async (route) => {
            const url = new URL(route.request().url());
            if (isStagingDestination(url.href)) {
              hosts.add(url.hostname);
              await route.continue();
            } else {
              const set = expectedBlocked(url, route.request().resourceType()) ? optionalBlocked : blocked;
              set.add(url.protocol === "https:" ? url.hostname : "non-HTTPS destination");
              await route.abort();
            }
          };
          const assetPath = (url) => url.startsWith(origin + "/_next/static/") &&
            new URL(url).pathname.endsWith(".js");
          const scan = (path, body) => {
            if (!body.length) return;
            scanned.add(path);
            if (secretPattern.test(body) || products.some((p) => body.includes(p))) flagged.add(path);
          };
          const observe = (request) => {
            if (assetPath(request.url())) discovered.add(cleanPath(request.url()));
          };
          const inspect = (request) => {
            if (!assetPath(request.url())) return;
            const path = cleanPath(request.url());
            if (scanned.has(path)) return;
            const reading = (async () => {
              const response = await request.response();
              if (response?.ok()) scan(path, await response.text());
            })().catch(() => {});
            pending.add(reading);
            void reading.finally(() => pending.delete(reading));
          };
          try {
            await context.route("**/*", intercept);
            context.on("request", observe);
            context.on("requestfinished", inspect);
            const page = await context.newPage();
            testPage = page;
            if (attended) {
              await page.setViewportSize(options.viewport);
              if (options.isMobile) {
                const cdp = await context.newCDPSession(page);
                await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
              }
            }
            async function go(path) {
              const result = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
              assert.ok(result?.ok() && new URL(page.url()).origin === origin);
              await acknowledgeAgeGate(page);
              return cleanPath(page.url());
            }
            phase = role ? "open member login" : "anonymous account gate";
            if (role) {
              // The regular Chrome mode intentionally reuses only one browser context.
              // Check the prior fixture was signed out before entering another password.
              if (attended) assert.equal(await go("/account"), "/login");
              assert.equal(await go("/login"), "/login");
              await page.getByLabel("Email", { exact: true }).fill(email(role));
              await page.getByLabel("Password", { exact: true }).fill(password);
              phase = "submit member login";
              const [login] = await Promise.all([
                page.waitForResponse((response) => response.url() === origin + "/auth/login" &&
                  response.request().method() === "POST", { timeout: 15_000 }),
                page.getByRole("button", { name: "Log in", exact: true }).click({ timeout: 15_000 })
              ]);
              const location = new URL(login.headers().location || "/login", origin);
              const code = location.searchParams.get("code");
              if (location.origin !== origin || location.pathname !== "/account") {
                throw new BrowserFinding(`member login did not reach Account (HTTP ${login.status()}${loginCodes.has(code) ? `, ${code}` : ""})`);
              }
              phase = "account sign-in and session refresh";
              await page.waitForURL((url) => url.origin === origin && url.pathname === "/account");
              assert.ok((await page.locator("body").innerText()).includes(email(role)));
              if (role === "legacy") assert.ok((await page.locator("body").innerText()).includes("Existing waiver recognized"));
              if (memberUsability) {
                const expectedRole = role === "pending" ? "Pending member" :
                  ["staff", "suspended"].includes(role) ? "Staff" : "Active member";
                assert.equal(await page.getByText(expectedRole, { exact: true }).count(), 1);
                assert.equal(await page.getByRole("link", { name: "Member Search", exact: true }).count(),
                  role === "staff" ? 1 : 0);
              }
              await page.reload({ waitUntil: "domcontentloaded" });
              assert.ok((await page.locator("body").innerText()).includes(email(role)));
              assertPayload(await page.content(), role);
            } else {
              assert.equal(await go("/account"), "/login");
              assertPayload(await page.content(), role);
            }
            phase = "membership layout";
            await go("/membership");
            const layout = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
            assert.ok(layout, "horizontal overflow on membership page");
            phase = "menu gate and fixture payload";
            const menuPath = await go("/menu");
            const catalog = permitMenu.has(role);
            const text = await page.locator("body").innerText();
            if (catalog) {
              assert.equal(menuPath, "/menu");
              assert.equal(await page.locator("article").count(), 2);
              for (const name of products) assert.ok(text.includes(name));
            } else {
              assert.ok(menuPath === "/login" || text.includes("Membership Required"));
            }
            if (catalogFixtures && catalog) {
              phase = "structured catalog rendering and private HTML cache";
              const notebook = page.locator("article").filter({ hasText: "Grid Notebook" });
              const tote = page.locator("article").filter({ hasText: "Canvas Tote" });
              assert.equal(await notebook.getByText("$6.00", { exact: true }).count(), 1);
              for (const label of ["$12.00", "Unavailable"]) {
                assert.equal(await tote.getByText(label, { exact: true }).count(), 1);
              }
              for (const label of ["Natural", "Blue"]) {
                assert.match(await tote.getByRole("list").innerText(), new RegExp(label));
              }
              assert.equal(await notebook.getByRole("img", { name: "Synthetic green notebook cover" }).count(), 1);
              assert.equal(await tote.getByRole("img", { name: "Synthetic canvas tote illustration" }).count(), 1);
              const html = await context.request.get(origin + "/menu", { maxRedirects: 0 });
              assert.ok(html.ok());
              for (const directive of ["private", "no-store"]) {
                assert.ok(html.headers()["cache-control"]?.split(",").map((part) => part.trim()).includes(directive));
              }
              assertPayload(await html.text(), role, { catalog: true });
            }
            if (memberUsability && role === "pending") {
              assert.equal(await page.getByRole("link", { name: "View Account Status", exact: true }).getAttribute("href"), "/account");
              assert.equal(await page.getByRole("link", { name: "Member Login", exact: true }).count(), 0);
              assert.equal(await page.getByRole("link", { name: "Become a Member", exact: true }).count(), 0);
            }
            assertPayload(await page.content(), role, { catalog });
            phase = "staff route and lookup";
            const staffLookup = role === "staff";
            const staffPath = await go("/admin/members");
            assert.equal(staffPath === "/admin/members", staffLookup);
            if (staffLookup) {
              await page.getByPlaceholder("Search by name or email").fill(otherEmail);
              await page.getByPlaceholder("Search by name or email").press("Enter");
              await page.getByRole("cell", { name: otherEmail, exact: true }).waitFor();
              assertPayload(await page.content(), role, { staffLookup });
              const lookup = await context.request.get(origin + "/admin/members?q=" + encodeURIComponent(otherEmail),
                { headers: { RSC: "1" }, maxRedirects: 0 });
              assert.ok(lookup.ok() && /text\/x-component/.test(lookup.headers()["content-type"] || ""));
              const staffBody = await lookup.text();
              assert.ok(staffBody.includes(otherEmail));
              assertPayload(staffBody, role, { staffLookup });
            } else {
              assertPayload(await page.content(), role);
            }

            if (catalogFixtures) {
              phase = "staff-only Studio route";
              const studio = await context.request.get(origin + "/studio", { maxRedirects: 0, timeout: 15_000 });
              if (staffLookup) assert.ok(studio.ok());
              else {
                assert.ok([302, 303, 307, 308].includes(studio.status()));
                assert.equal(new URL(studio.headers().location, origin).pathname, "/account");
              }
              assertPayload(await studio.text(), role);
            }

            for (const path of protectedPaths) {
              phase = `standalone RSC ${path}`;
              const raw = await context.request.get(origin + path, {
                headers: { RSC: "1" }, maxRedirects: 0, timeout: 15_000
              });
              const body = await raw.text();
              const expected = path === "/menu" ? catalog : path === "/account" ? Boolean(role) : staffLookup;
              assert.ok(raw.status() < 400);
              const flight = /text\/x-component/.test(raw.headers()["content-type"] || "");
              if (expected) assert.ok(raw.ok() && flight, "no standalone RSC payload");
              if (path === "/menu" && catalog) {
                for (const name of products) assert.ok(body.includes(name));
                if (catalogFixtures) for (const directive of ["private", "no-store"]) {
                  assert.ok(raw.headers()["cache-control"]?.split(",").map((part) => part.trim()).includes(directive));
                }
              }
              assertPayload(body, role, { catalog: path === "/menu" && catalog, staffLookup: path === "/admin/members" && staffLookup });
            }

            if (prototypeDisabled) {
              phase = "hosted prototype routes remain read-only and disabled";
              for (const path of [...disabledPaths, ...staffRoutes]) {
                for (const headers of [{}, { RSC: "1" }]) {
                  const response = await context.request.get(origin + path, { headers, maxRedirects: 0, timeout: 15000 });
                  assertDisabledResponse({
                    path, role, status: response.status(), location: response.headers().location, body: await response.text(),
                    rsc: headers.RSC === "1", contentType: response.headers()["content-type"],
                    cacheControl: response.headers()["cache-control"]
                  });
                }
              }
            }

            if (role) {
              phase = "logout and account gate";
              const logout = await context.request.post(origin + "/auth/logout", { maxRedirects: 0 });
              assert.ok([302, 303, 307, 308].includes(logout.status()), "logout did not redirect");
              assert.equal(await go("/account"), "/login");
            }
            if (prototypeDisabled) return "Hosted prototype HTML and RSC denied; existing role and catalog checks completed";
            return catalogFixtures ?
              "HTML, RSC, Studio gate, catalog projection and cache, navigation and session checks" :
              "HTML, inline and standalone RSC, role boundaries, navigation and session checks";
          } catch (error) {
            const reason = error instanceof BrowserFinding ? error.auditDetail :
              error?.name === "TimeoutError" ? "timed out" :
              error?.code === "ERR_ASSERTION" ? "assertion did not match" : "browser operation failed";
            throw new BrowserFinding(`${phase}: ${reason}`);
          } finally {
            context.off("request", observe);
            context.off("requestfinished", inspect);
            await Promise.all(pending);
            // A navigation may cancel a bundle response. Retry the known immutable
            // staging URL once through the already-authenticated staging context.
            for (const path of discovered) {
              if (scanned.has(path)) continue;
              try {
                const response = await context.request.get(origin + path, { maxRedirects: 0, timeout: 8000 });
                try {
                  if (response.ok()) scan(path, await response.text());
                } finally { await response.dispose(); }
              } catch { /* Count unread assets as incomplete coverage below. */ }
            }
            if (attended) {
              await context.unroute("**/*", intercept);
              if (testPage) await testPage.close();
            } else {
              await context.close();
            }
          }
        });
      }
    }
    await check("Browser network allowlist", () => {
      if (blocked.size) throw new BrowserFinding(`unexpected blocked hosts: ${[...blocked].sort().join(", ")}`);
      return `Allowed hosts: ${[...hosts].sort().join(", ")}; approved stylesheet exclusion blocked: ${[...optionalBlocked].sort().join(", ") || "none"}`;
    });
    await check("Deployed JavaScript coverage", () => {
      if (flagged.size) throw new BrowserFinding(`protected markers in ${flagged.size} deployed JavaScript responses`);
      if (!scanned.size || scanned.size !== discovered.size) {
        throw new BrowserFinding(`bundle coverage incomplete: inspected ${scanned.size} of ${discovered.size} requested staging JavaScript assets`);
      }
      return `All ${scanned.size} requested staging JavaScript assets inspected in memory; no protected markers`;
    });
  } finally {
    if (attended) await attended.close();
    else await browser.close();
  }
}
