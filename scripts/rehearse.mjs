#!/usr/bin/env node
// Plays the path a judge would take, from a clean copy of the committed code, and writes down what the screen said.
//   node scripts/rehearse.mjs [--times 3] [--out rehearsal.json]
// Run 1 starts cold: fresh clone, fresh install, fresh build, new browser. A last run loses the server halfway and must recover.
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  args = process.argv.slice(2);
const option = (name, other) => {
  const i = args.indexOf(name);
  return i < 0 ? other : args[i + 1];
};
const times = Number(option("--times", 3)),
  PORT = 4329,
  KINDS = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".woff2": "font/woff2",
    ".svg": "image/svg+xml",
  };
const need = (ok, why) => {
  if (!ok) throw new Error(why);
};
const seconds = (t) => +((Date.now() - t) / 1000).toFixed(1);

function step(command, argv, cwd) {
  const p = spawnSync(command, argv, { cwd, encoding: "utf8", maxBuffer: 1e9 });
  need(
    p.status === 0,
    `${command} ${argv.join(" ")} ended with ${p.status}: ${(p.stderr || p.stdout || "").slice(-800)}`,
  );
}
/** A plain file server under a sub-folder, like GitHub Pages. */
function serve(folder) {
  const sockets = new Set(),
    server = createServer((q, a) => {
      const path = normalize(
          decodeURIComponent(new URL(q.url, "http://x").pathname),
        ).replace(/^\/whose-heartbeat\//, ""),
        file = join(folder, path || "index.html");
      if (
        !q.url.startsWith("/whose-heartbeat/") ||
        !file.startsWith(folder) ||
        !existsSync(file)
      ) {
        a.writeHead(404).end();
        return;
      }
      a.writeHead(200, {
        "content-type": KINDS[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      }).end(readFileSync(file));
    });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  return new Promise((done) =>
    server.listen(PORT, "127.0.0.1", () =>
      done({
        stop: () =>
          new Promise((r) => {
            sockets.forEach((s) => s.destroy());
            server.close(r);
          }),
      }),
    ),
  );
}

async function journey(chromium, dist, breakIt) {
  const t = Date.now(),
    seen = {},
    errors = [],
    outside = [];
  let server = await serve(dist);
  const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || undefined,
    }),
    page = await browser.newPage({
      viewport: { width: 1440, height: 810 },
      acceptDownloads: true,
    });
  page.setDefaultTimeout(90_000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (
      !r.url().startsWith(`http://127.0.0.1:${PORT}/`) &&
      !/^(data|blob):/.test(r.url())
    )
      outside.push(r.url());
  });
  const press = (name) =>
      page.getByRole("button", { name, exact: true }).click(),
    text = async (s) =>
      (await page.locator(s).first().innerText()).replace(/\s+/g, " ").trim();
  try {
    // 1. The moment: two hearts and one sensor, the electrode's answer, and what happened next.
    await page.goto(`http://127.0.0.1:${PORT}/whose-heartbeat/`);
    await page.getByRole("button", { name: "That’s the baby" }).waitFor();
    await page.getByText("137").first().waitFor();
    seen.first_question_after_s = seconds(t);
    await page
      .getByRole("slider", { name: "Sensor on the mother’s belly" })
      .press("ArrowRight");
    await page
      .locator(".sentence")
      .filter({ hasText: "61is the baby’s heart" })
      .waitFor();
    await page
      .getByRole("slider", { name: "Sensor on the mother’s belly" })
      .press("ArrowLeft");
    await page
      .locator(".sentence")
      .filter({ hasText: "137is the baby’s heart" })
      .waitFor();
    await press("That’s the baby");
    await page
      .getByRole("button", { name: "Play what happened next" })
      .waitFor();
    await page.getByRole("heading", { name: /^The mix-up lasted/ }).waitFor();
    await page.waitForFunction(() =>
      /likely not the baby/.test(
        document
          .querySelector("input[type=range]")
          ?.getAttribute("aria-valuetext") ?? "",
      ),
    );
    seen.moment = await page.getByRole("slider").getAttribute("aria-valuetext");
    seen.who_noticed = await page
      .getByRole("heading", { name: /^The mix-up lasted/ })
      .innerText();
    need(
      /Monitor 137\. Baby’s electrode 61\./.test(seen.moment),
      `the reveal says: ${seen.moment}`,
    );
    await press("See what came after");
    await page.getByRole("button", { name: "See all 129 minutes" }).waitFor();
    seen.after = await text(".caption");
    await press("See all 129 minutes");
    await page.getByRole("link", { name: "Go through this birth" }).waitFor();
    await press("Back to the minute");
    await press("Play what happened next");
    await page.getByRole("button", { name: "Pause" }).waitFor();
    // 2. All births. In the last run the server goes away before they are loaded, and comes back.
    if (breakIt) await server.stop();
    await page.getByRole("link", { name: "Review a birth" }).click();
    if (breakIt) {
      const again = page.getByRole("button", { name: "Try again" }).first();
      await again.waitFor();
      seen.while_down = await text("main");
      need(/Try again/.test(seen.while_down), "a lost server is not explained");
      seen.while_down = seen.while_down.slice(0, 200);
      server = await serve(dist);
      for (
        let i = 0;
        i < 40 &&
        (await page.getByRole("button", { name: "Try again" }).count());
        i++
      ) {
        await page.getByRole("button", { name: "Try again" }).first().click();
        await page.waitForTimeout(500);
      }
      seen.recovered = true;
    }
    await page.getByText(/^22 hours of recording read/).waitFor();
    seen.births = await page
      .locator(".births tbody tr")
      .allInnerTexts()
      .then((rows) => rows.map((x) => x.replace(/\s+/g, " ").trim()));
    // 3. One birth: decide, then the software and the electrode answer, then the record.
    await page.getByRole("link", { name: "Birth 7" }).click();
    await page
      .locator(".what")
      .filter({ hasText: /^You decided: the baby’s/ })
      .waitFor();
    seen.first_answer = await text(".what");
    await page.getByRole("button", { name: /^Next, / }).click();
    await page.getByText("Whose heartbeat was on the screen?").waitFor();
    need(
      !(await page.locator(".column .blue").isVisible()),
      "the electrode is visible before the decision",
    );
    await page.keyboard.press("m");
    await page
      .locator(".what")
      .filter({ hasText: /^You decided: the mother’s/ })
      .waitFor();
    seen.decision = await text(".what");
    seen.record = await text(".sum");
    const saved = page.waitForEvent("download");
    await press("Save as a table");
    seen.table = readFileSync(await (await saved).path(), "utf8")
      .trim()
      .split("\n")
      .slice(0, 2);
    need(
      seen.table[1]?.includes("mother") || seen.table.length > 1,
      "the saved table is empty",
    );
    // 4. The evidence.
    await page.getByRole("link", { name: "Evidence" }).click();
    await page.locator(".compare").first().waitFor();
    seen.results = await text("h1");
    need(!errors.length, `errors on the page: ${errors}`);
    need(!outside.length, `asked another server: ${outside}`);
    return { ok: true, seconds: seconds(t), ...seen };
  } catch (e) {
    return {
      ok: false,
      seconds: seconds(t),
      why: e.message
        .replace(/\x1b\[[0-9;]*m/g, "")
        .split("\n")
        .filter(Boolean)
        .slice(0, 3)
        .join(" "),
      ...seen,
    };
  } finally {
    await browser.close();
    await server.stop();
  }
}

const began = Date.now(),
  copy = join(mkdtempSync(join(tmpdir(), "rehearsal-")), "whose-heartbeat");
step("git", ["clone", "-q", ROOT, copy], ROOT);
step("npm", ["ci", "--no-audit", "--no-fund"], join(copy, "web"));
step("npm", ["run", "build"], join(copy, "web"));
const revision = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: copy,
    encoding: "utf8",
  }).stdout.trim(),
  cold = seconds(began);
console.log(
  `revision ${revision.slice(0, 7)}, installed and built from nothing in ${cold} s`,
);
const { chromium } = createRequire(join(copy, "web/package.json"))(
    "@playwright/test",
  ),
  runs = [];
for (let i = 1; i <= times + 1; i++) {
  const lost = i > times,
    r = await journey(chromium, join(copy, "web/dist"), lost);
  runs.push({
    run: i,
    kind: lost
      ? "server lost and restarted"
      : i === 1
        ? "cold start"
        : "repeat",
    ...r,
  });
  console.log(
    `${r.ok ? "ok    " : "FAILED"} run ${i} (${runs.at(-1).kind}) in ${r.seconds} s${r.ok ? "" : `: ${r.why}`}`,
  );
}
const same =
  new Set(
    runs
      .filter((r) => r.ok)
      .map((r) =>
        JSON.stringify([
          r.moment,
          r.who_noticed,
          r.after,
          r.births,
          r.first_answer,
          r.decision,
          r.record,
          r.table,
          r.results,
        ]),
      ),
  ).size === 1;
console.log(
  same ? "every run said the same" : "FAILED the runs did not all say the same",
);
const failed = runs.filter((r) => !r.ok).length + (same ? 0 : 1);
if (option("--out"))
  writeFileSync(
    option("--out"),
    `${JSON.stringify({ revision, cold_start_s: cold, input: "recorded births (real data), replayed", runs, failed }, null, 1)}\n`,
  );
process.exit(failed ? 1 : 0);
