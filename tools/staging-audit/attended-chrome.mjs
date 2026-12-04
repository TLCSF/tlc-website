import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { origin } from "./core.mjs";

const chromeExecutable = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export function loopbackEndpoint(file) {
  const [port, socket] = file.trim().split(/\r?\n/);
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535 ||
      !/^\/devtools\/browser\/[a-f0-9-]+$/i.test(socket ?? "")) {
    throw new Error("Unexpected Chrome debugging endpoint");
  }
  return `ws://127.0.0.1:${port}${socket}`;
}

export async function openAttendedChrome() {
  const profile = await mkdtemp(join(tmpdir(), "tlc-attended-chrome-"));
  // Launch normal Chrome. The administrator enables debugging only after sign-in.
  const chrome = spawn(chromeExecutable, [
    `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", origin + "/login"
  ], { stdio: "ignore" });
  let exited = false;
  const stopped = new Promise((resolve) => {
    chrome.once("exit", () => { exited = true; resolve(); });
    chrome.once("error", () => { exited = true; resolve(); });
  });
  const cleanup = async () => {
    if (!exited) {
      chrome.kill("SIGTERM");
      await Promise.race([stopped, delay(3000)]);
      if (!exited) {
        chrome.kill("SIGKILL");
        await stopped;
      }
    }
    await rm(profile, { recursive: true, force: true });
  };
  const interrupt = () => { void cleanup().finally(() => process.exit(130)); };
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  const close = async () => {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
    await cleanup();
  };
  try {
    process.stderr.write(
      "In the new temporary Chrome window, complete normal Vercel sign-in first. Leave the TLC login page open.\n" +
      "Then open chrome://inspect/#remote-debugging in another tab in THAT window, enable remote debugging, and approve Chrome's connection prompt.\n"
    );
    const deadline = Date.now() + 300_000;
    let socket;
    while (!socket && !exited && Date.now() < deadline) {
      try {
        socket = loopbackEndpoint(await readFile(join(profile, "DevToolsActivePort"), "utf8"));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        await delay(500);
      }
    }
    if (!socket) throw new Error("Temporary Chrome did not enable debugging");
    const browser = await chromium.connectOverCDP(socket, { timeout: 45_000 });
    const context = browser.contexts()[0];
    const page = context?.pages().find((candidate) => {
      const url = new URL(candidate.url());
      return url.origin === origin && url.pathname === "/login";
    });
    if (!page) throw new Error("The temporary browser did not have a staging login");
    await page.getByRole("heading", { name: "Member Login" }).waitFor({ timeout: 15_000 });
    return { browser, context, close };
  } catch (error) {
    await close();
    throw error;
  }
}
