import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertDisabledResponse, assertPrototypeSource, assertStudioSource } from "./prototype-disabled.mjs";

const root = new URL("../../", import.meta.url);
const tracked = (name) => readFileSync(new URL(name, root), "utf8");

test("checks absent or guarded submission source without invoking an action", () => {
  assert.match(assertPrototypeSource(() => undefined), /absent/);
  assert.match(assertPrototypeSource(tracked), /denies Vercel runtime/);
  assert.throws(() => assertPrototypeSource((name) => name.endsWith("environment.ts")
    ? tracked(name).replace(" || env.VERCEL", "") : tracked(name)));
  assert.throws(() => assertPrototypeSource((name) => name.endsWith("actions.ts")
    ? tracked(name).replace("if (!member) return", "if (member) return") : tracked(name)));
  assert.doesNotThrow(() => assertStudioSource(tracked));
});

test("protected routes require a clean 404 or the guest account login gate", () => {
  const route = { path: "/merchandise", role: "active", status: 404, body: "Page unavailable" };
  assert.doesNotThrow(() => assertDisabledResponse(route));
  assert.throws(() => assertDisabledResponse({ ...route, status: 200 }));
  assert.throws(() => assertDisabledResponse({ ...route, body: "Submit test order" }));
  const guest = { ...route, role: null, path: "/account/test-orders", status: 307, location: "/login?next=%2Faccount%2Ftest-orders" };
  assert.doesNotThrow(() => assertDisabledResponse(guest));
  assert.throws(() => assertDisabledResponse({ ...guest, role: "active" }));
  assert.throws(() => assertDisabledResponse({ ...guest, location: "https://example.invalid/login" }));
});
