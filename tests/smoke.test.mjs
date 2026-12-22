/**
 * smoke.test.mjs — this repository's own quick tier.
 *
 * The Rope repo is a Markdown rules repo with a small CLI, so its tests are a
 * structure check, not a suite: every skill has a readable frontmatter block,
 * every relative reference resolves, and the CLI still installs. Derived and
 * written back to `.rope/routes.md` as the declared quick tier.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, stat, mkdir, writeFile } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { analyzeAuditSnapshot } from "../skills/rope-web-typography/scripts/audit-ui.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

async function skills() {
  const dir = join(ROOT, "skills");
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

async function assertReadable(path) {
  const info = await stat(path);
  assert.ok(info.size > 0, path + " is empty");
  const body = await readFile(path, "utf8");
  assert.ok(!body.includes("\0"), path + " contains a null byte");
  return body;
}

test("every skill declares frontmatter with a name and a description", async () => {
  for (const name of await skills()) {
    const body = await assertReadable(join(ROOT, "skills", name, "SKILL.md"));
    const frontmatter = body.match(/^---\n([\s\S]*?)\n---\n/);
    assert.ok(frontmatter, name + "/SKILL.md has no frontmatter block");
    assert.match(frontmatter[1], new RegExp("^name: " + name + "$", "m"),
      name + "/SKILL.md must declare its own directory name as `name`");
    const description = frontmatter[1].match(/^description: (.+)$/m);
    assert.ok(description, name + "/SKILL.md has no description");
    assert.ok(description[1].length <= 1024, name + "/SKILL.md description exceeds 1024 characters");
  }
});

test("every relative reference inside a skill resolves from its installed directory", async () => {
  const root = join(ROOT, "skills");
  const missing = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(path);
        continue;
      }
      if (!entry.name.endsWith(".md")) continue;
      const body = await readFile(path, "utf8");
      for (const match of body.matchAll(/\]\(([^)#\s]+\.[a-z0-9]+)(#[^)\s]*)?\)/gi)) {
        const target = match[1];
        if (target.startsWith("http") || target.startsWith("/")) continue;
        const resolved = resolve(dirname(path), target);
        if (!resolved.startsWith(root)) continue;
        try {
          await stat(resolved);
        } catch {
          missing.push(path.replace(ROOT + "/", "") + " → " + target);
        }
      }
    }
  };
  await walk(root);
  assert.deepEqual(missing, [], "references that do not resolve from an installed skill:\n" + missing.join("\n"));
});

test("the CLI still reports usage and installs the bundled skills", async () => {
  const helper = spawnSync("node", [join(ROOT, "bin/rope.js"), "--help"], { encoding: "utf8" });
  assert.equal(helper.status, 0, helper.stderr);
  assert.match(helper.stdout, /rope add/);

  const target = await mkdtemp(join(tmpdir(), "rope-smoke-"));
  try {
    // stale layout from an older bundle: a retired workflow file, a retired
    // whole skill dir, and a user-local settings.json that must survive.
    await mkdir(join(target, "rope-go", "workflows"), { recursive: true });
    await writeFile(join(target, "rope-go", "workflows", "go-execute.js"), "// retired kernel\n");
    await mkdir(join(target, "rope-retired"), { recursive: true });
    await writeFile(join(target, "rope-retired", "SKILL.md"), "---\nname: rope-retired\n---\n");
    await mkdir(join(target, "rope-harness-presets"), { recursive: true });
    await writeFile(join(target, "rope-harness-presets", "settings.json"), "{}\n");

    const install = spawnSync("node", [join(ROOT, "bin/rope.js"), "add", "--target", target], { encoding: "utf8" });
    assert.equal(install.status, 0, install.stderr);
    for (const name of await skills()) {
      await assertReadable(join(target, name, "SKILL.md"));
    }
    for (const script of ["audit-ui.mjs", "layout-metrics.mjs", "compare-ui.mjs"]) {
      await assertReadable(join(target, "rope-web-typography", "scripts", script));
    }
    for (const bench of ["cases.md", "answer-key.md"]) {
      await assertReadable(join(target, "rope-tech-article-review", "benchmarks", bench));
    }
    await assertRemoved(join(target, "rope-go", "workflows"));
    await assertRemoved(join(target, "rope-retired"));
    await assertReadable(join(target, "rope-harness-presets", "settings.json"));
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test("rope-web-typography audit-ui.mjs CLI help and invariant analyzer", async () => {
  const scriptPath = join(ROOT, "skills", "rope-web-typography", "scripts", "audit-ui.mjs");
  const help = spawnSync("node", [scriptPath, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--url/);

  const buggySnapshot = {
    viewport: { width: 390, height: 844 },
    overflow: {
      docEl: { scrollWidth: 390, clientWidth: 390 },
      main: { scrollWidth: 394, clientWidth: 390 },
      protrudingElements: [{ selector: "div.date-picker", right: 394, text: "2026-12-17" }],
    },
    forms: {
      selects: [{ selector: "select.date", appearance: "menulist", webkitAppearance: "menulist" }],
      rowControls: [
        { selector: "div.seg", containerId: "tb1", rect: { top: 240, height: 50 } },
        { selector: "select.cat", containerId: "tb1", rect: { top: 242, height: 44 } },
      ],
    },
    touchTargets: [
      { tag: "button", selector: "button.prev", rect: { width: 28, height: 28 }, isInlineParagraphLink: false, inDenseList: false, isPrimaryAction: true, hasVisibleBorder: false, isTab: false },
      { tag: "a", selector: "a.short-pill", rect: { width: 96, height: 44 }, isInlineParagraphLink: false, inDenseList: true, hasVisibleBorder: true, isTab: false },
      { tag: "a", selector: "a.tiny-link", rect: { width: 64, height: 20 }, isInlineParagraphLink: false, inDenseList: true, hasVisibleBorder: false, isTab: false },
    ],
    chromeBudget: { firstContentTop: 460 },
    orphanRows: [
      { selector: "div.header-bar", containerWidth: 370, usedSpan: 140, leftVoid: 220, rightVoid: 10, text: "图例 详情" },
    ],
    typography: {
      microFonts: [{ selector: "span.badge", fontSize: 10, text: "+662" }],
      smallCjkPrimary: [{ selector: "article > a", fontSize: 12, text: "测试中文简介" }],
      nonTabularNumbers: [{ selector: "span.likes", text: "42139 赞" }],
      mobileWidows: [{ selector: "p.notice", text: "点赞超过 200", firstLineWidth: 320, lastLineWidth: 32 }],
    },
    contrast: [
      { kind: "placeholder", selector: "input.search", text: "搜索", ratio: 2.54, isLargeText: false },
      { kind: "border", selector: "input.search", label: "input.search", ratio: 1.24, bgContrast: 1.04 },
    ],
    layering: {
      maxStickyZ: 40,
      dialogs: [{ selector: "div[role='dialog']", label: "图例", zIndex: "30" }],
    },
  };

  const buggyResult = analyzeAuditSnapshot(buggySnapshot);
  assert.ok(buggyResult.summary.P0 >= 4, "expected >= 4 P0 findings");
  assert.ok(buggyResult.summary.P1 >= 3, "expected >= 3 P1 findings");
  assert.ok(buggyResult.summary.P2 >= 2, "expected >= 2 P2 findings");
  assert.ok(buggyResult.summary.advisory >= 5, "expected >= 5 advisory findings");
  assert.ok(
    buggyResult.findings.some((f) => f.target === "a.tiny-link" && f.invariant === "touch-target-spacing-review" && f.ruleType === "heuristic"),
    "expected undersized spaced link to remain a manual review candidate"
  );

  for (const [invariant, severity] of [
    ["horizontal-overflow", "P0"],
    ["form-control-consistency", "P1"],
    ["form-control-consistency", "advisory"],
    ["touch-and-pill-proportion", "advisory"],
    ["touch-target-comfort", "advisory"],
    ["mobile-chrome-budget", "advisory"],
    ["orphan-wrapped-row", "advisory"],
    ["typography-and-contrast", "P0"],
    ["typography-and-contrast", "P1"],
    ["typography-and-contrast", "P2"],
    ["typography-and-contrast", "advisory"],
    ["z-index-layering", "P0"],
  ]) {
    assert.ok(
      buggyResult.findings.some((f) => f.invariant === invariant && f.severity === severity),
      `missing expected finding: ${invariant} (${severity})`
    );
  }

  const cleanSnapshot = {
    viewport: { width: 390, height: 844 },
    overflow: {
      docEl: { scrollWidth: 390, clientWidth: 390 },
      main: { scrollWidth: 390, clientWidth: 390 },
      protrudingElements: [],
    },
    forms: {
      selects: [{ selector: "select.date", appearance: "none", webkitAppearance: "none" }],
      rowControls: [
        { selector: "div.seg", containerId: "tb1", rect: { top: 240, height: 44 } },
        { selector: "select.cat", containerId: "tb1", rect: { top: 240, height: 44 } },
      ],
    },
    touchTargets: [
      { tag: "button", selector: "button.prev", rect: { width: 44, height: 44 }, isInlineParagraphLink: false, inDenseList: false, hasVisibleBorder: false, isTab: false },
      { tag: "a", selector: "a.dense-link", rect: { width: 96, height: 32 }, isInlineParagraphLink: false, inDenseList: true, hasVisibleBorder: false, isTab: false },
      { tag: "button", selector: "button.step", rect: { width: 44, height: 44 }, compositeRect: { width: 200, height: 44 }, isInlineParagraphLink: false, inDenseList: false, hasVisibleBorder: false, isTab: false },
    ],
    chromeBudget: { firstContentTop: 340 },
    orphanRows: [],
    typography: {
      microFonts: [],
      smallCjkPrimary: [],
      nonTabularNumbers: [],
      mobileWidows: [],
    },
    contrast: [
      { kind: "placeholder", selector: "input.search", text: "搜索", ratio: 4.83, isLargeText: false },
      { kind: "border", selector: "input.search", label: "input.search", ratio: 3.36, bgContrast: 1.04 },
    ],
    layering: {
      maxStickyZ: 40,
      dialogs: [{ selector: "div[role='dialog']", label: "图例", zIndex: "50" }],
    },
  };

  const cleanResult = analyzeAuditSnapshot(cleanSnapshot);
  assert.equal(cleanResult.summary.total, 0, JSON.stringify(cleanResult.findings));

  // 重复同类告警去重合并，累计 occurrences
  const dupResult = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    typography: {
      smallCjkPrimary: [
        { selector: "article.row", fontSize: 12, text: "第一条" },
        { selector: "article.row", fontSize: 12, text: "第二条" },
      ],
    },
  });
  assert.equal(dupResult.findings.length, 1);
  assert.equal(dupResult.findings[0].occurrences, 2);

  // 矛盾-10：mobileWidows 告警不得输出 "undefined"
  assert.ok(
    !buggyResult.findings.some((f) => f.message.includes("undefined")),
    "findings message must not contain literal undefined"
  );

  // 矛盾-01：menu 角色 zIndex 20 高于 sticky 10 不应误报 P2；zIndex auto 应报 P0
  const menuOk = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    layering: {
      maxStickyZ: 10,
      dialogs: [{ kind: "menu", selector: "div[role='menu']", zIndex: "20" }],
    },
  });
  assert.equal(menuOk.summary.total, 0, JSON.stringify(menuOk.findings));

  const menuBlocked = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    layering: {
      maxStickyZ: 10,
      dialogs: [{ kind: "menu", selector: "div[role='menu']", zIndex: "auto" }],
    },
  });
  assert.equal(menuBlocked.summary.P0, 1);

  // 膨胀-02：z-index 高于 sticky 但 < 50 的 dialog 报 advisory 而非 P2
  const dialogLowZ = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    layering: {
      maxStickyZ: 10,
      dialogs: [{ kind: "dialog", selector: "div[role='dialog']", zIndex: "30" }],
    },
  });
  assert.equal(dialogLowZ.summary.advisory, 1);
  assert.equal(dialogLowZ.summary.P2, 0);

  // 矛盾-03：不足 24px 的孤立目标按 spacing exception 候选标记并交由人工核查。
  const narrowDenseLink = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    touchTargets: [
      { tag: "a", selector: "a.narrow-dense", rect: { width: 18, height: 32 }, isInlineParagraphLink: false, inDenseList: true, hasVisibleBorder: false, isTab: false },
    ],
  });
  assert.equal(narrowDenseLink.summary.P1, 0);
  assert.equal(narrowDenseLink.findings.some((f) => f.invariant === "touch-target-spacing-review" && f.ruleType === "heuristic"), true);

  // 矛盾-02：缺失 Playwright 时应安全降级并写出 01-audit-metrics.json
  const outDir = await mkdtemp(join(tmpdir(), "rope-audit-degraded-"));
  try {
    const res = spawnSync(
      "node",
      [scriptPath, "--url", "http://127.0.0.1:0", "--out", outDir, "--playwright-path", "/nonexistent/playwright"],
      { encoding: "utf8" }
    );
    assert.equal(res.status, 0, res.stderr);
    const report = JSON.parse(await readFile(join(outDir, "01-audit-metrics.json"), "utf8"));
    assert.equal(report.degraded, true);
    assert.equal(report.runs.length, 3);
    assert.ok(report.runs.every((r) => r.skipped === true && typeof r.reason === "string" && r.reason.length > 0));
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});

async function assertRemoved(path) {
  await assert.rejects(() => stat(path), undefined, path + " should have been retired by reinstall");
}
