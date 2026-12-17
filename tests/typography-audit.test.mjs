import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import { analyzeAuditSnapshot, inferFirstContentTop, parseCliArgs } from '../skills/rope-web-typography/scripts/audit-ui.mjs';
import { collectLayoutMetrics } from '../skills/rope-web-typography/scripts/layout-metrics.mjs';

const mobile = (touchTargets) => analyzeAuditSnapshot({
  viewport: { width: 390, height: 844 },
  touchTargets,
});

const target = (selector, rect, extra = {}) => ({
  tag: 'a', selector, rect, isInlineParagraphLink: false, inDenseList: false,
  hasVisibleBorder: false, isTab: false, ...extra,
});

test('list cardinality does not change WCAG target-size threshold', () => {
  const one = mobile([target('a.one', { x: 10, y: 10, width: 23, height: 30 })]);
  const five = mobile(Array.from({ length: 5 }, (_, i) => target(`a.${i}`, {
    x: 10 + i * 50, y: 10, width: 23, height: 30,
  })));
  assert.equal(one.findings.some((f) => f.target === 'a.one' && f.ruleType === 'hard'), false);
  assert.equal(five.findings.some((f) => f.ruleType === 'hard'), false);
  assert.ok(one.findings.some((f) => f.target === 'a.one' && f.ruleType === 'heuristic'));
  const standardLink = mobile([target('a.standard', { x: 10, y: 10, width: 28, height: 28 }, { isLink: true })]);
  assert.equal(standardLink.findings.length, 0);
});

test('undersized targets fail the 24px rule when 24px spacing circles overlap', () => {
  const result = mobile([
    target('a.first', { x: 10, y: 10, width: 20, height: 20 }),
    target('button.second', { x: 31, y: 10, width: 44, height: 44 }, { tag: 'button' }),
  ]);
  assert.ok(result.findings.some((f) => f.invariant === 'touch-target-size' && f.ruleType === 'hard'));
  assert.equal(result.findings.some((f) => f.invariant === 'touch-target-overlap'), false);
});

test('actual click-target rectangle overlap is checked separately from spacing circles', () => {
  const result = mobile([
    target('button.first', { x: 10, y: 10, width: 30, height: 30 }, { tag: 'button' }),
    target('button.second', { x: 35, y: 10, width: 30, height: 30 }, { tag: 'button' }),
  ]);
  assert.ok(result.findings.some((f) => f.invariant === 'touch-target-overlap' && f.ruleType === 'heuristic'));
});

test('spacing exception is measured from click targets and never uses a parent composite box', () => {
  const result = mobile([
    target('a.first', { x: 10, y: 10, width: 20, height: 20 }, {
      compositeRect: { x: 0, y: 0, width: 100, height: 44 },
    }),
    target('a.second', { x: 80, y: 10, width: 20, height: 20 }),
  ]);
  assert.equal(result.findings.some((f) => f.ruleType === 'hard'), false);
  assert.ok(result.findings.some((f) => f.ruleType === 'heuristic' && /人工/.test(f.message)));
});

test('44px is a design recommendation and aligned flex controls of different heights are not flagged', () => {
  const result = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    forms: { rowControls: [
      { selector: 'button.a', containerId: 'row', rect: { top: 20, height: 44 } },
      { selector: 'button.b', containerId: 'row', rect: { top: 30, height: 24 } },
    ] },
    touchTargets: [target('button.small', { x: 10, y: 100, width: 32, height: 32 }, { tag: 'button', isPrimaryAction: true })],
  });
  assert.equal(result.findings.some((f) => f.invariant === 'form-control-consistency'), false);
  assert.ok(result.findings.some((f) => f.invariant === 'touch-target-comfort' && f.ruleType === 'heuristic'));

  const topAligned = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    forms: { rowControls: [
      { selector: 'button.tall', containerId: 'row', rect: { top: 20, height: 44 } },
      { selector: 'select.short', containerId: 'row', rect: { top: 20, height: 32 } },
    ] },
  });
  assert.ok(topAligned.findings.some((f) => f.invariant === 'form-control-consistency'));
});

test('center-aligned controls with different heights do not conflict with the top-alignment check', () => {
  for (const [height, top] of [[32, 26], [24, 30]]) {
    const result = analyzeAuditSnapshot({
      viewport: { width: 390, height: 844 },
      forms: { rowControls: [
        { selector: 'button.primary', containerId: 'row', rect: { top: 20, height: 44 } },
        { selector: 'select.secondary', containerId: 'row', rect: { top, height } },
      ] },
    });
    assert.equal(result.findings.some((f) => f.invariant === 'form-control-consistency' && f.severity === 'P1'), false);
  }
});

test('same-top controls with a real height difference retain the P1 alignment finding', () => {
  const result = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    forms: { rowControls: [
      { selector: 'button.primary', containerId: 'row', rect: { top: 20, height: 44 } },
      { selector: 'select.secondary', containerId: 'row', rect: { top: 20, height: 32 } },
    ] },
  });
  assert.ok(result.findings.some((f) => f.invariant === 'form-control-consistency' && f.severity === 'P1'));
  assert.equal(result.findings.find((f) => f.invariant === 'form-control-consistency')?.ruleType, 'heuristic');
});

test('axe injection that leaves window.axe missing is reported as unavailable', async () => {
  const { tryRunAxe } = await import('../skills/rope-web-typography/scripts/audit-ui.mjs');
  const fakePage = {
    addScriptTag: async () => {},
    evaluate: async (callback) => runInNewContext(`(${callback.toString()})()`, { window: {} }),
  };
  const result = await tryRunAxe(fakePage, { axePath: '/virtual/axe.min.js' });
  assert.equal(result.available, false);
  assert.match(result.reason, /window\.axe/);
  assert.deepEqual(result.violations, []);
});

test('short Chinese final lines containing a short number are detected', () => {
  const result = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    typography: { mobileWidows: [{ selector: 'p.notice', text: '点赞超过 200', firstLineWidth: 320, lastLineWidth: 32 }] },
  });
  assert.ok(result.findings.some((f) => f.invariant === 'typography-and-contrast' && f.ruleType === 'heuristic'));
});

test('all findings expose a rule type independently from severity', () => {
  const result = analyzeAuditSnapshot({
    viewport: { width: 390, height: 844 },
    overflow: { docEl: { scrollWidth: 400, clientWidth: 390 } },
  });
  assert.ok(result.findings.length);
  assert.ok(result.findings.every((f) => ['hard', 'design-system', 'heuristic'].includes(f.ruleType)));
});

test('24px AA sizing applies on desktop too', () => {
  const result = analyzeAuditSnapshot({
    viewport: { width: 1280, height: 800 },
    touchTargets: [
      target('button.small', { x: 10, y: 10, width: 20, height: 24 }, { tag: 'button' }),
      target('button.near', { x: 20, y: 10, width: 40, height: 40 }, { tag: 'button' }),
    ],
  });
  assert.ok(result.findings.some((f) => f.invariant === 'touch-target-size' && f.ruleType === 'hard'));
  assert.equal(result.findings.some((f) => f.invariant === 'touch-target-comfort'), false);
});

test('default content selection discovers semantic list items; explicit unmatched selection stays empty', {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  assert.equal(parseCliArgs([]).contentSelector, '');
  assert.equal(parseCliArgs(['--content-selector', 'main .missing']).contentSelector, 'main .missing');
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent('<main><ul><li>First item</li><li>Second item</li></ul></main>');
    const automatic = await page.evaluate(collectLayoutMetrics, '');
    assert.equal(automatic.totalItems, 2);
    assert.equal(inferFirstContentTop(automatic), automatic.items[0].top - automatic.viewport.scrollY);

    const explicitUnmatched = await page.evaluate(collectLayoutMetrics, 'main .missing');
    assert.equal(explicitUnmatched.totalItems, 0);
    assert.equal(inferFirstContentTop(explicitUnmatched), null);
  } finally {
    await browser.close();
  }
});
