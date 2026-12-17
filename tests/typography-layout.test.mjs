import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { analyzeLayoutMetrics, collectLayoutMetrics } from "../skills/rope-web-typography/scripts/layout-metrics.mjs";

test("collector is serializable for page.evaluate", () => {
  const source = collectLayoutMetrics.toString();
  assert.match(source, /contentSelector/);
  assert.doesNotMatch(source, /\b(?:require|process|documentFromModule)\b/);
});

test("viewport counts use two-axis intersection and clipping boundaries", {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 300, height: 200 } });
    const collect = () => page.evaluate(collectLayoutMetrics, ".item");
    await page.setContent(`<style>
      *{box-sizing:border-box}html,body{margin:0;width:300px;height:200px}
      .item{position:absolute;width:60px;height:30px;overflow:visible}
    </style><main>
      <div class="item" style="left:0;top:0">Full viewport corner</div>
      <div class="item" style="left:240px;top:0;width:60px">Full width edge</div>
      <div class="item" style="left:-20px;top:40px">Partial left</div>
      <div class="item" style="left:280px;top:40px">Partial right</div>
      <div class="item" style="left:0;top:-10px">Partial top</div>
      <div class="item" style="left:0;top:190px">Partial bottom</div>
      <div class="item" style="left:-60px;top:80px">Outside left</div>
      <div class="item" style="left:0;top:-30px">Outside top</div>
      <div class="item" style="left:0;top:200px">Touches bottom edge</div>
      <div class="item" style="left:300px;top:80px">Touches right edge</div>
    </main>`);
    const viewport = await collect();
    assert.equal(viewport.schemaVersion, "layout-metrics-v2");
    assert.equal(viewport.totalItems, 10, "offscreen entries remain available for stable comparison");
    assert.deepEqual(viewport.items.map((item) => item.visible), [true, true, true, true, true, true, false, false, false, false]);
    assert.deepEqual(viewport.items.map((item) => item.complete), [true, true, false, false, false, false, false, false, false, false]);
    assert.equal(viewport.visibleItems, 6);
    assert.equal(viewport.completeItems, 2);
    const keys = viewport.items.map((item) => item.key);
    await page.setViewportSize({ width: 280, height: 180 });
    const resized = await collect();
    assert.deepEqual(resized.items.map((item) => item.key), keys, "viewport clipping does not change item identity");
    await page.setViewportSize({ width: 300, height: 200 });

    await page.setContent(`<style>
      *{box-sizing:border-box}html,body{margin:0;width:300px;height:200px}
      .clip{position:absolute;left:50px;top:50px;width:100px;height:80px;border:5px solid black}
      .clip.auto{overflow:auto}.clip.scroll{overflow:scroll}.clip.hidden{overflow:hidden}.clip.clip{overflow:clip}
      .item{position:absolute;width:80px;height:30px}
    </style><main>
      <div class="clip auto"><div class="item" style="left:-20px;top:0">Auto partial left</div><div class="item" style="left:90px;top:0">Auto outside right</div></div>
      <div class="clip scroll" style="top:80px"><div class="item" style="left:0;top:65px">Scroll partial bottom</div></div>
      <div class="clip hidden" style="top:110px"><div class="item" style="left:110px;top:0">Hidden outside right</div><div class="item" style="left:0;top:65px">Hidden partial bottom</div></div>
      <div class="clip clip" style="left:170px"><div class="item" style="left:0;top:0">Clip fully inside</div><div class="item" style="left:90px;top:0">Clip outside right</div></div>
      <div class="clip hidden" style="left:0;top:0"><div class="clip hidden" style="left:100px;top:0"><div class="item" style="left:-80px;top:0;width:200px">Spans disjoint clips</div></div></div>
    </main>`);
    const clipped = await collect();
    assert.equal(clipped.totalItems, 8, "items clipped by inner scrollers remain in the data set");
    assert.deepEqual(clipped.items.map((item) => item.visible), [true, false, true, false, true, true, false, false]);
    assert.deepEqual(clipped.items.map((item) => item.complete), [false, false, false, false, false, true, false, false]);
    assert.equal(clipped.visibleItems, 4);
    assert.equal(clipped.completeItems, 1);
    assert.equal(new Set(clipped.items.map((item) => item.key)).size, clipped.totalItems);
  } finally {
    await browser.close();
  }
});

test("fractional inner clip boundaries preserve a fully contained item", {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 300, height: 200 } });
    await page.setContent(`<style>
      *{box-sizing:border-box}html,body{margin:0;width:300px;height:200px}
      .clip{position:absolute;left:20.25px;top:20.25px;width:120.5px;height:102.1875px;border:1px solid;overflow:hidden}
      .item{position:absolute;left:0;top:0;width:100%;height:100.1875px}
    </style><main><div class="clip"><div class="item">Ends at fractional clip edge</div></div></main>`);
    const metrics = await page.evaluate(collectLayoutMetrics, ".item");
    const geometry = await page.locator(".item").evaluate((item) => {
      const rect = item.getBoundingClientRect();
      const clip = item.parentElement;
      return {
        itemBottom: rect.bottom,
        clipInnerBottom: clip.getBoundingClientRect().bottom - Number.parseFloat(getComputedStyle(clip).borderBottomWidth),
        clientHeight: clip.clientHeight,
      };
    });
    assert.equal(geometry.itemBottom, geometry.clipInnerBottom, "the item ends exactly at the fractional padding edge");
    assert.equal(geometry.clientHeight, 100, "clientHeight drops the fractional CSS pixel");
    assert.equal(metrics.visibleItems, 1);
    assert.equal(metrics.completeItems, 1, "fractional edge contact remains fully contained");
  } finally {
    await browser.close();
  }
});

test("browser collector covers content shapes, counts, states, and conservative spacing clues", {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 720 } });
    const collect = (selector) => page.evaluate(collectLayoutMetrics, selector);
    const rows = (count, height = 28) => Array.from({ length: count }, (_, index) =>
      `<li class="row"><a class="hit" href="/item-${index}">Entry ${index}</a></li>`).join("");

    await page.setContent(`<main><article class="action-row"><button class="save-old" aria-label="Save changes">Save</button><a class="delete-old" href="/records/7">Delete</a><input aria-label="Search" value="sensitive user text"></article></main>`);
    const actionKeysBefore = await collect("main article");
    const firstActions = actionKeysBefore.items[0].interactionTargets;
    assert.equal(firstActions.length, 3);
    assert.ok(firstActions.every((action) => /^[a-z0-9]+$/.test(action.actionKey)), "action identities are compact hashes");
    assert.ok(firstActions.every((action) => !JSON.stringify(action).includes("Save changes") && !JSON.stringify(action).includes("/records/7")));
    const saveKey = firstActions.find((action) => action.target.includes("save-old")).actionKey;
    const deleteKey = firstActions.find((action) => action.target.includes("delete-old")).actionKey;
    const searchKey = firstActions.find((action) => action.target.includes("input")).actionKey;
    await page.locator(".save-old").evaluate((button) => button.classList.replace("save-old", "save-new"));
    await page.locator(".delete-old").evaluate((link) => link.classList.replace("delete-old", "delete-new"));
    await page.locator("input").fill("changed user text");
    const actionKeysAfter = await collect("main article");
    assert.equal(actionKeysAfter.items[0].interactionTargets.find((action) => action.target.includes("save-new")).actionKey, saveKey, "CSS selector changes do not alter action identity");
    assert.equal(actionKeysAfter.items[0].interactionTargets.find((action) => action.target.includes("delete-new")).actionKey, deleteKey);
    assert.equal(actionKeysAfter.items[0].interactionTargets.find((action) => action.target.includes("input")).actionKey, searchKey, "editable input values do not contribute to action identity");

    for (const count of [0, 1, 4, 5, 20]) {
      await page.setContent(`<style>ul{margin:0;padding:0;list-style:none}.row{height:28px}.hit{height:100%;display:flex;align-items:center;line-height:18px}</style><main><ul>${rows(count)}</ul></main>`);
      const metrics = await collect("main .list");
      assert.equal(metrics.totalItems, 0, "explicit unmatched selectors do not fall back to main");
      const selected = await collect("main li.row");
      assert.equal(selected.totalItems, count);
      assert.equal(selected.completeItems, count);
      assert.equal(typeof selected.viewport.scrollY, "number");
      assert.equal(selected.items.some((item) => Object.hasOwn(item, "text")), false, "item copy is represented by fingerprints and geometry only");
      assert.equal(new Set(selected.items.map((item) => item.key)).size, count);
    }

    await page.setContent(`<style>ul{margin:0;padding:0;list-style:none}.row{height:28px}.hit{height:100%;display:flex;align-items:center}</style><main><ul class="list">${rows(5)}</ul></main>`);
    const fromContainer = await collect("main .list");
    assert.equal(fromContainer.totalItems, 5, "single container selectors expand to repeated semantic children");
    const firstItem = await collect("main .row:first-child");
    assert.equal(firstItem.totalItems, 1, "single component selectors remain a single item");

    await page.setContent(`<main><article><h1>Long article</h1><p>${"Long text for measuring lines. ".repeat(50)}</p></article></main>`);
    const article = await collect("main article");
    assert.equal(article.contentKind, "article");
    assert.ok(article.items[0].textLineTops.length > 10);
    assert.equal(article.completeItems, 1);

    await page.setContent(`<main><table><tbody>${Array.from({ length: 4 }, (_, i) => `<tr><td>Row ${i}</td><td><a href="/r${i}">Open</a></td></tr>`).join("")}</tbody></table></main>`);
    const table = await collect("main tbody tr");
    assert.equal(table.contentKind, "table");
    assert.equal(table.totalItems, 4);

    await page.setContent(`<main><form><label>Search <input type="search" name="search" value="one"></label><label>Type <select name="type"><option value="a" selected>A</option><option value="b">B</option></select></label></form></main>`);
    const form = await collect("main form");
    assert.equal(form.contentKind, "form");
    await page.locator("input").fill("two");
    assert.notEqual((await collect("main form")).stateKey, form.stateKey, "search value is reflected only through hashed state");

    await page.setContent(`<main><section class="dashboard">${Array.from({ length: 4 }, (_, i) => `<div class="widget"><h2>Metric ${i}</h2><strong>${i * 12}</strong></div>`).join("")}</section><dialog open><p>Dialog content</p><button>Close</button></dialog></main>`);
    const dashboard = await collect("main .widget");
    assert.equal(dashboard.contentKind, "dashboard");
    assert.equal(dashboard.totalItems, 4);
    const dialog = await collect("dialog");
    assert.equal(dialog.contentKind, "dialog");

    await page.setContent(`<style>ul{margin:0;padding:0;list-style:none}.row{height:44px}.hit{height:100%;display:flex;align-items:center;line-height:18px}</style><main><ul>${rows(4)}</ul></main>`);
    const spacious = await collect("main .row");
    const rhythm = analyzeLayoutMetrics(spacious);
    assert.ok(spacious.items[1].precedingGap >= 20);
    assert.ok(rhythm.some((finding) => finding.invariant === "content-hit-area-proportion"));
    for (const finding of rhythm) {
      assert.equal(finding.severity, "advisory");
      assert.equal(finding.ruleType, "heuristic");
      assert.equal(typeof finding.target, "string");
      assert.equal(typeof finding.message, "string");
      assert.ok("detail" in finding);
    }
    await page.addStyleTag({ content: ".row{height:28px}.hit{height:100%}" });
    const compact = await collect("main .row");
    assert.deepEqual(compact.items.map((item) => item.key), spacious.items.map((item) => item.key));
    assert.equal(compact.dataKey, spacious.dataKey, "layout changes do not alter data identity");
    assert.ok(!analyzeLayoutMetrics(compact).some((finding) => finding.invariant === "content-layout-rhythm"));
    await page.locator("main ul").evaluate((list) => list.append(list.firstElementChild));
    const reordered = await collect("main .row");
    assert.equal(reordered.dataKey, compact.dataKey, "reordering the same items preserves data identity");
    assert.notDeepEqual(reordered.items.map((item) => item.key), compact.items.map((item) => item.key));
    await page.locator("main .hit").first().evaluate((link) => link.setAttribute("href", "/different-data"));
    const changedHref = await collect("main .row");
    assert.notEqual(changedHref.dataKey, reordered.dataKey, "a changed content href changes data identity");
    await page.locator(".hit").first().evaluate((link) => link.setAttribute("aria-expanded", "true"));
    const expanded = await collect("main .row");
    assert.notEqual(expanded.stateKey, compact.stateKey, "the identity of the expanded row contributes to UI state");
    assert.equal(expanded.dataKey, changedHref.dataKey);
    assert.equal(analyzeLayoutMetrics(compact).length, 0, "compressing the target removes the spacing advisory");

    await page.addStyleTag({ content: ".row{height:64px}" });
    const widelyGrouped = await collect("main .row");
    assert.ok(analyzeLayoutMetrics(widelyGrouped).some((finding) => finding.invariant === "content-layout-rhythm"), "large measured text gaps produce a distinct rhythm clue");

    await page.setContent(`<style>ul{margin:0;padding:0;list-style:none}.row{margin:0;padding:0}.row p{margin:0}.row p+p{margin-top:40px}</style><main><ul>${Array.from({ length: 4 }, (_, i) => `<li class="row"><p>Entry ${i}</p><p>Additional detail ${i}</p></li>`).join("")}</ul></main>`);
    const weakAffinity = await collect("main .row");
    assert.ok(analyzeLayoutMetrics(weakAffinity).some((finding) => finding.invariant === "content-affinity-rhythm"), "large within-item text gaps are compared with group spacing");

    await page.setContent(`<main><ul><li class="row"><div>Entry title</div><details><summary>More details</summary><div><p>Extra domain line one</p><p>Extra domain line two</p><p>Extra domain line three</p><button>Hidden detail action</button></div></details></li></ul></main>`);
    const details = page.locator("details");
    const closedDetails = await collect("main li.row");
    assert.equal(closedDetails.items[0].textLineTops.length, 2, "closed details content does not add measured lines");
    assert.equal(closedDetails.items[0].interactionTargets.length, 1, "the visible summary remains while closed details controls are excluded");
    await details.locator("summary").click();
    const openDetails = await collect("main li.row");
    assert.ok(openDetails.items[0].textLineTops.length > closedDetails.items[0].textLineTops.length, "opening details includes its rendered lines");
    assert.equal(openDetails.items[0].interactionTargets.length, 2, "opening details includes its visible control");
    assert.equal(openDetails.dataKey, closedDetails.dataKey, "expansion preserves item data identity");
    assert.notEqual(openDetails.stateKey, closedDetails.stateKey);

    await page.setContent(`<style>.partial{margin-top:900px}</style><main><div class="row">Visible</div><div class="row partial">Below fold</div><div class="row hidden" hidden>Hidden by filter</div></main>`);
    const partial = await collect("main .row");
    assert.equal(partial.totalItems, 2, "hidden filter rows are excluded");
    assert.equal(partial.visibleItems, 1);
    assert.equal(partial.completeItems, 1);

    await page.setContent(`<main><div class="single"><h2>Multiple actions</h2><button class="stacked">One</button><button class="stacked">Two</button></div></main><style>.stacked{display:block;width:100%;height:44px}.side{display:inline-block;width:49%;height:44px}</style>`);
    const stacked = await collect(".single");
    assert.ok(analyzeLayoutMetrics(stacked).some((finding) => finding.invariant === "content-hit-area-proportion"), "one item with vertically stacked large actions is detected");
    await page.setContent(`<main><div class="single"><h2>Side by side</h2><button class="side">One</button><button class="side">Two</button></div></main><style>.side{display:inline-block;width:49%;height:44px}</style>`);
    const sideBySide = await collect(".single");
    assert.ok(!analyzeLayoutMetrics(sideBySide).some((finding) => finding.invariant === "content-hit-area-proportion"), "same-row actions do not count as vertical stacking");
  } finally {
    await browser.close();
  }
});
