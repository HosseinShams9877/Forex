import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [, , base, outputDirectory] = process.argv;
const { PHASE7_LIGHTHOUSE, PHASE7_BROWSER } = process.env;
if (!base || !outputDirectory || !PHASE7_LIGHTHOUSE || !PHASE7_BROWSER) {
  throw new Error("Pass the local origin and report directory. Set PHASE7_LIGHTHOUSE and PHASE7_BROWSER to the module and Chrome paths.");
}

const importLighthouse = (path) => import(pathToFileURL(resolve(PHASE7_LIGHTHOUSE, path)));
const { default: lighthouse } = await importLighthouse("core/index.js");
const { default: desktop } = await importLighthouse("core/config/desktop-config.js");
const output = resolve(outputDirectory);
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(output, "chrome-"));
const chrome = spawn(PHASE7_BROWSER, [
  "--headless", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking",
  "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ...(process.env.PHASE7_CHROME_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });

const targets = [
  ["home", "/"],
  ["analysis", "/analysis"],
  ["blog", "/blog"],
  ["trades", "/trades"],
  ["courses", "/courses"],
  ["article", "/analysis/major-pairs/eur-usd-weekly-outlook-the-range-holds-above-1-0850"],
  ["course", "/courses/price-action-foundations"],
];
const minimums = { performance: 90, accessibility: 95, "best-practices": 95, seo: 95 };

try {
  const port = await new Promise((done, reject) => {
    let stderr = "";
    const timeout = setTimeout(() => reject(new Error("Chrome did not report its debug port.")), 15000);
    chrome.once("error", (error) => { clearTimeout(timeout); reject(error); });
    chrome.once("exit", () => { clearTimeout(timeout); reject(new Error(`Chrome exited before the audit. ${stderr}`)); });
    chrome.stderr.on("data", (chunk) => {
      stderr = (stderr + String(chunk)).slice(-4000);
      const detected = String(chunk).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (detected) { clearTimeout(timeout); done(Number(detected[1])); }
    });
  });
  for (const [label, path] of targets) {
    const result = await lighthouse(new URL(path, base).href, {
      port, logLevel: "error", onlyCategories: Object.keys(minimums), maxWaitForLoad: 15000,
    }, desktop);
    if (!result || result.lhr.runtimeError) throw new Error(result?.lhr.runtimeError?.message ?? "Missing audit result.");
    await writeFile(join(output, `${label}.json`), JSON.stringify(result.lhr));
    const scores = Object.fromEntries(Object.entries(result.lhr.categories).map(([name, category]) => [name, Math.round(category.score * 100)]));
    console.log(path, JSON.stringify(scores));
    if (Object.entries(minimums).some(([name, minimum]) => scores[name] < minimum)) process.exitCode = 1;
  }
} finally {
  chrome.kill();
}
