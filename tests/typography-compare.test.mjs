import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compareAuditReports } from '../skills/rope-web-typography/scripts/compare-ui.mjs';

const scriptPath = path.resolve('skills/rope-web-typography/scripts/compare-ui.mjs');

function run({ engine = 'chromium', width = 390, height = 844, layoutWidth = width, layoutHeight = height, stateKey = 'default', dataKey = 'same-content-set', items = baseItems, findings = [], axeAvailable = true, chromeTop = 260, scrollY = 0, visibleItems = items.length, completeItems = items.length, totalItems = items.length } = {}) {
  return {
    label: `${engine}-${width}x${height}`,
    engine,
    viewport: { width, height },
    skipped: false,
    chromeBudget: { firstContentTop: chromeTop },
    findings,
    axeAvailable,
    layout: { schemaVersion: 'layout-metrics-v2', dataKey, stateKey, totalItems, visibleItems, completeItems, viewport: { width: layoutWidth, height: layoutHeight, scrollY }, items },
  };
}

function report(runs) {
  return { meta: { generatedAt: '2026-12-17T00:00:00.000Z' }, degraded: false, runs };
}

const baseItems = [
  { key: 'article:a', top: 300, height: 80, text: 'A' },
  { key: 'article:b', top: 400, height: 92, text: 'B' },
];

test('compare reorders by stable item key and reports density metrics without treating them as hard failures', () => {
  const before = report([run()]);
  const after = report([run({
    items: [...baseItems].reverse(),
    visibleItems: 2,
    completeItems: 1,
    chromeTop: 280,
  })]);
  const result = compareAuditReports(before, after);

  assert.equal(result.status, 'comparable');
  assert.deepEqual(result.comparisons[0].items, [
    { key: 'article:a', before: { top: 300, height: 80 }, after: { top: 300, height: 80 }, heightDelta: 0 },
    { key: 'article:b', before: { top: 400, height: 92 }, after: { top: 400, height: 92 }, heightDelta: 0 },
  ]);
  assert.equal(result.comparisons[0].firstItemTop.delta, 0);
  assert.equal(result.comparisons[0].counts.completeItems.delta, -1);
  assert.equal(result.comparisons[0].whitespace.firstContentTop.delta, 20);
  assert.ok(result.needsExplanation.length > 0);
  assert.deepEqual(result.hardFailures, []);
});

test('individual item growth remains visible even when the mean item height falls', () => {
  const before = report([run()]);
  const after = report([run({ items: [
    { key: 'article:a', top: 300, height: 100, text: 'A' },
    { key: 'article:b', top: 400, height: 50, text: 'B' },
  ] })]);
  const result = compareAuditReports(before, after);

  assert.equal(result.comparisons[0].meanItemHeight.delta, -11);
  assert.ok(result.needsExplanation.some((item) => item.type === 'item-height-increased' && item.key === 'article:a'));
  assert.deepEqual(result.hardFailures, []);
});

test('new P0/P1 findings are hard failures; lower severity findings remain visible as explanatory changes', () => {
  const before = report([run()]);
  const after = report([run({ findings: [
    { invariant: 'horizontal-overflow', severity: 'P0', message: 'overflow', target: 'main', ruleType: 'hard' },
    { invariant: 'mobile-chrome-budget', severity: 'advisory', message: 'large chrome', target: 'main', ruleType: 'heuristic' },
  ] })]);
  const result = compareAuditReports(before, after);

  assert.ok(result.hardFailures.some((item) => item.type === 'new-finding' && item.severity === 'P0'));
  assert.ok(result.needsExplanation.some((item) => item.type === 'new-finding' && item.severity === 'advisory'));
  assert.deepEqual(result.unresolvedBeforeFindings, []);
});

test('existing P0/P1 findings are reported as unresolved after the change', () => {
  const finding = { invariant: 'touch-target', severity: 'P1', message: 'too small', target: 'button.save' };
  const result = compareAuditReports(report([run({ findings: [finding] })]), report([run({ findings: [{ ...finding, message: 'target remains too small' }] })]));
  assert.deepEqual(result.hardFailures, []);
  assert.ok(result.unresolvedAfterFindings.some((item) => item.severity === 'P1' && item.run === 'chromium-390x844'));
});

test('a P1 moved from desktop to mobile is a new finding in the matched mobile run', () => {
  const finding = { invariant: 'touch-target', severity: 'P1', message: 'too small', target: 'button.save' };
  const before = report([run({ width: 1366, findings: [finding] }), run({ findings: [] })]);
  const after = report([run({ width: 1366, findings: [] }), run({ findings: [finding] })]);
  const result = compareAuditReports(before, after);
  assert.ok(result.hardFailures.some((item) => item.type === 'new-finding' && item.run === 'chromium-390x844'));
  assert.ok(result.findingChanges.added.some((item) => item.run === 'chromium-390x844'));
  assert.ok(result.findingChanges.resolved.some((item) => item.run === 'chromium-1366x844'));
});

test('legacy, skipped, missing, and mismatched evidence is explicitly non-comparable', () => {
  const modern = report([run()]);
  const cases = [
    report([{ label: 'mobile-chromium', engine: 'chromium', viewport: { width: 390, height: 844 }, skipped: false, findings: [] }]),
    report([{ ...run(), skipped: true, reason: 'browser unavailable' }]),
    report([run({ stateKey: 'expanded' })]),
    report([run({ engine: 'webkit' })]),
    report([run({ dataKey: 'different-content-set', items: [{ key: 'article:c', top: 300, height: 80 }] })]),
    report([run({ scrollY: 12 })]),
    report([run({ totalItems: 3 })]),
    report([run({ visibleItems: 2, completeItems: 3 })]),
    report([run({ layoutWidth: 400 })]),
    report([{ ...run(), findings: undefined }]),
    { ...modern, degraded: true },
  ];

  for (const other of cases) {
    const result = compareAuditReports(modern, other);
    assert.equal(result.status, 'non-comparable');
    assert.ok(result.nonComparableReasons.length > 0);
  }
  const legacyLayout = report([run()]);
  legacyLayout.runs[0].layout.schemaVersion = 'layout-metrics-v1';
  assert.equal(compareAuditReports(legacyLayout, report([run()])).status, 'non-comparable');
});

test('axe availability must be explicit and equal before axe findings can be compared', () => {
  const axeFinding = { invariant: 'typography-and-contrast', severity: 'P1', message: 'axe-core 无障碍违规 [button-name]: Missing name', target: 'button', ruleType: 'hard', detail: { id: 'button-name', impact: 'serious', nodes: 1 } };
  const before = report([run({ findings: [axeFinding] })]);
  const after = report([run({ findings: [] })]);

  const missing = structuredClone(after);
  delete missing.runs[0].axeAvailable;
  const missingResult = compareAuditReports(before, missing);
  assert.equal(missingResult.status, 'non-comparable');
  assert.ok(missingResult.nonComparableReasons.some((reason) => /axeAvailable/.test(reason)));
  assert.deepEqual(missingResult.findingChanges.resolved, []);

  const unavailable = report([run({ findings: [], axeAvailable: false })]);
  const mismatch = compareAuditReports(before, unavailable);
  assert.equal(mismatch.status, 'non-comparable');
  assert.deepEqual(mismatch.findingChanges.resolved, []);

  const bothUnavailable = report([run({ axeAvailable: false })]);
  const noAxeCoverage = compareAuditReports(bothUnavailable, bothUnavailable);
  assert.equal(noAxeCoverage.status, 'comparable');
  assert.match(noAxeCoverage.conclusion, /axe 未覆盖/);

  const withNewHardFailure = report([run({ axeAvailable: false, findings: [
    { invariant: 'horizontal-overflow', severity: 'P1', message: 'overflow', target: 'main', ruleType: 'hard' },
  ] })]);
  const combinedConclusion = compareAuditReports(bothUnavailable, withNewHardFailure);
  assert.ok(combinedConclusion.hardFailures.some((item) => item.type === 'new-finding'));
  assert.match(combinedConclusion.conclusion, /新增 P0\/P1/);
  assert.match(combinedConclusion.conclusion, /axe 未覆盖/);
});

test('axe rule IDs distinguish findings on the same target while message edits remain tolerated', () => {
  const finding = (id, message) => ({ invariant: 'typography-and-contrast', severity: 'P1', message, target: 'button.save', ruleType: 'hard', detail: { id, impact: 'serious', nodes: 1 } });
  const result = compareAuditReports(
    report([run({ findings: [finding('button-name', 'axe-core 无障碍违规 [button-name]: Missing name')] })]),
    report([run({ findings: [finding('link-name', 'axe-core 无障碍违规 [link-name]: Missing name')] })]),
  );
  assert.ok(result.findingChanges.added.some((item) => item.detail.id === 'link-name'));
  assert.ok(result.findingChanges.resolved.some((item) => item.detail.id === 'button-name'));

  const messageOnly = compareAuditReports(
    report([run({ findings: [finding('button-name', 'old wording')] })]),
    report([run({ findings: [finding('button-name', 'revised wording')] })]),
  );
  assert.deepEqual(messageOnly.findingChanges, { added: [], resolved: [] });
});

test('text rhythm, cross-item text spacing, and action geometry changes require explanation', () => {
  const withGeometry = (overrides = {}) => [
    { key: 'article:a', top: 300, height: 80, textTop: 304, textBottom: 350, textLineTops: [304, 326], textLineHeights: [18, 18], textGaps: [4], precedingGap: null, interactionTargets: [{ target: 'button:nth-of-type(1)', top: 360, left: 20, width: 80, height: 40, textHeight: 16, extraHeight: 24 }] },
    { key: 'article:b', top: 400, height: 92, textTop: 404, textBottom: 450, textLineTops: [404, 426], textLineHeights: [18, 18], textGaps: [4], precedingGap: 54, interactionTargets: [] },
  ].map((item) => ({ ...item, ...(overrides[item.key] || {}) }));
  const before = report([run({ items: withGeometry() })]);
  const after = report([run({ items: withGeometry({
    'article:a': { top: 320, textTop: 324, textBottom: 370, textLineTops: [324, 350], textLineHeights: [18, 18], textGaps: [8], interactionTargets: [{ target: 'button.changed-css-path', top: 384, left: 20, width: 100, height: 44, textHeight: 16, extraHeight: 28 }] },
    'article:b': { precedingGap: 62 },
  }) })]);
  const result = compareAuditReports(before, after);

  assert.equal(result.status, 'comparable');
  assert.ok(result.needsExplanation.some((item) => item.type === 'text-geometry-changed' && item.key === 'article:a'));
  assert.ok(result.needsExplanation.some((item) => item.type === 'inter-item-text-gap-changed' && item.key === 'article:b'));
  assert.ok(result.needsExplanation.some((item) => item.type === 'interaction-geometry-changed' && item.key === 'article:a'));
  assert.equal(result.comparisons[0].items[0].textGaps.after[0], 8, 'raw comparison detail remains available');
});

test('moving a whole item does not count its controls as internally repositioned', () => {
  const item = (top) => ({ key: 'article:a', top, height: 80, interactionTargets: [{ target: `button.top-${top}`, top: top + 60, left: 20, width: 80, height: 40 }] });
  const result = compareAuditReports(report([run({ items: [item(300)] })]), report([run({ items: [item(340)] })]));
  assert.ok(result.needsExplanation.some((entry) => entry.type === 'item-position-changed'));
  assert.ok(!result.needsExplanation.some((entry) => entry.type === 'interaction-geometry-changed'));
});

test('action identities expose same-size control swaps without depending on selector paths', () => {
  const item = (actions) => ({ key: 'article:a', top: 300, height: 80, interactionTargets: actions });
  const action = (actionKey, left, target) => ({ actionKey, target, top: 350, left, width: 80, height: 44, textHeight: 16, extraHeight: 28 });
  const result = compareAuditReports(
    report([run({ items: [item([action('save-hash', 20, 'button.save'), action('delete-hash', 120, 'button.delete')])] })]),
    report([run({ items: [item([action('save-hash', 120, 'button.renamed-save'), action('delete-hash', 20, 'button.renamed-delete')])] })]),
  );
  assert.equal(result.status, 'comparable');
  const changes = result.needsExplanation.filter((entry) => entry.type === 'interaction-geometry-changed');
  assert.deepEqual(changes.map((entry) => entry.actionKey).sort(), ['delete-hash', 'save-hash']);
  assert.ok(!result.needsExplanation.some((entry) => entry.type === 'interaction-pairing-uncertain'));
});

test('selector renames and whole-item translations preserve action geometry', () => {
  const item = (top, target) => ({ key: 'article:a', top, height: 80, interactionTargets: [{ actionKey: 'open-hash', target, top: top + 60, left: 20, width: 80, height: 40 }] });
  const result = compareAuditReports(
    report([run({ items: [item(300, 'button.old-class')] })]),
    report([run({ items: [item(400, 'button.new-class')] })]),
  );
  assert.ok(result.needsExplanation.some((entry) => entry.type === 'item-position-changed'));
  assert.ok(!result.needsExplanation.some((entry) => entry.type === 'interaction-geometry-changed'));
});

test('uncertain action pairing is explicit and does not hide uniquely paired changes', () => {
  const action = (fields = {}) => ({ top: 350, width: 80, height: 44, left: 20, ...fields });
  const before = [action({ actionKey: 'unique', left: 20 }), action({ actionKey: 'duplicate', left: 120 }), action({ actionKey: 'duplicate', left: 220 })];
  const after = [action({ actionKey: 'unique', left: 40 }), action({ actionKey: 'duplicate', left: 120 }), action({ actionKey: 'duplicate', left: 220 })];
  const duplicateResult = compareAuditReports(report([run({ items: [{ key: 'article:a', top: 300, height: 80, interactionTargets: before }] })]), report([run({ items: [{ key: 'article:a', top: 300, height: 80, interactionTargets: after }] })]));
  assert.ok(duplicateResult.needsExplanation.some((entry) => entry.type === 'interaction-pairing-uncertain'));
  assert.ok(duplicateResult.needsExplanation.some((entry) => entry.type === 'interaction-geometry-changed' && entry.actionKey === 'unique'));

  const noIdentity = [action(), action({ left: 120 })];
  const legacyResult = compareAuditReports(report([run({ items: [{ key: 'article:a', top: 300, height: 80, interactionTargets: noIdentity }] })]), report([run({ items: [{ key: 'article:a', top: 300, height: 80, interactionTargets: noIdentity }] })]));
  assert.ok(legacyResult.needsExplanation.some((entry) => entry.type === 'interaction-pairing-uncertain'));
  assert.ok(!legacyResult.needsExplanation.some((entry) => entry.type === 'interaction-geometry-changed'));
});

test('interior text and action changes are explained while the item frame stays fixed', () => {
  const base = { key: 'article:a', top: 300, height: 80, textTop: 304, textBottom: 350, textLineTops: [304, 326], textLineHeights: [18, 18], textGaps: [4], interactionTargets: [{ target: 'button.save', top: 360.1, left: 20, width: 80, height: 40 }] };
  const changed = { ...base, textLineTops: [304, 330], textGaps: [8], interactionTargets: [{ target: 'button.save', top: 364.1, left: 20, width: 88, height: 44 }] };
  const result = compareAuditReports(report([run({ items: [base] })]), report([run({ items: [changed] })]));
  assert.equal(result.comparisons[0].items[0].heightDelta, 0);
  assert.ok(result.needsExplanation.some((item) => item.type === 'text-geometry-changed' && item.key === 'article:a'));
  assert.ok(result.needsExplanation.some((item) => item.type === 'interaction-geometry-changed' && item.key === 'article:a'));

  const translated = (top) => ({ ...base, top, textTop: top + 4, textBottom: top + 50, textLineTops: [top + 4, top + 26], interactionTargets: [{ target: `button.${top}`, top: top + 60.1, left: 20, width: 80, height: 40 }] });
  const translationResult = compareAuditReports(report([run({ items: [translated(90.1)] })]), report([run({ items: [translated(190.1)] })]));
  assert.ok(!translationResult.needsExplanation.some((item) => item.type === 'interaction-geometry-changed'));
});

test('same dataKey with a different actual key set is non-comparable', () => {
  const before = report([run()]);
  const after = report([run({ items: [{ key: 'article:c', top: 300, height: 80 }, baseItems[1]] })]);
  const result = compareAuditReports(before, after);
  assert.equal(result.status, 'non-comparable');
  assert.ok(result.nonComparableReasons.some((reason) => /key 集合/.test(reason)));
});

test('empty item lists have no first-item movement', () => {
  const emptyRun = run({ items: [], totalItems: 0, visibleItems: 0, completeItems: 0 });
  const result = compareAuditReports(report([emptyRun]), report([emptyRun]));
  assert.equal(result.comparisons[0].firstItemTop.delta, null);
  assert.ok(!result.needsExplanation.some((item) => item.type === 'first-item-position-changed'));
});

test('CLI writes 05-comparison.json and uses a distinct exit code for non-comparable evidence', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rope-typography-compare-'));
  try {
    const beforePath = path.join(dir, 'before.json');
    const afterPath = path.join(dir, 'after.json');
    const outDir = path.join(dir, 'out');
    await writeFile(beforePath, JSON.stringify(report([run()])));
    await writeFile(afterPath, JSON.stringify(report([run({ items: [...baseItems].reverse() })])));

    const good = spawnSync('node', [scriptPath, '--before', beforePath, '--after', afterPath, '--out', outDir], { encoding: 'utf8' });
    assert.equal(good.status, 0, good.stderr);
    const output = JSON.parse(await readFile(path.join(outDir, '05-comparison.json'), 'utf8'));
    assert.equal(output.status, 'comparable');

    await writeFile(afterPath, JSON.stringify(report([{ label: 'mobile-chromium', engine: 'chromium', viewport: { width: 390, height: 844 }, skipped: false, findings: [] }])));
    const degraded = spawnSync('node', [scriptPath, '--before', beforePath, '--after', afterPath, '--out', outDir], { encoding: 'utf8' });
    assert.equal(degraded.status, 2, degraded.stderr);
    const nonComparable = JSON.parse(await readFile(path.join(outDir, '05-comparison.json'), 'utf8'));
    assert.equal(nonComparable.status, 'non-comparable');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
