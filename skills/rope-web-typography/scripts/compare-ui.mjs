#!/usr/bin/env node

/** Compare two audit-ui reports without turning missing evidence into a pass. */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const LAYOUT_SCHEMA = 'layout-metrics-v2';
const GEOMETRY_FIELDS = [
  'textTop', 'textBottom', 'textLineTops', 'textLineHeights', 'textGaps',
  'precedingGap', 'hitAreaHeight', 'extraHitAreaHeight', 'textHeight',
];

export function formatUsage() {
  return `compare-ui — 比较两份 UI 排版体检报告

用法：
  node compare-ui.mjs --before <01-audit-metrics.json> --after <01-audit-metrics.json> --out <dir>

选项：
  --before <file>  改造前报告（必填）
  --after <file>   改造后报告（必填）
  --out <dir>      输出目录（必填；写入 05-comparison.json）
  -h, --help       显示帮助
`;
}

export function parseCliArgs(argv) {
  const opts = { before: '', after: '', out: '', help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
      continue;
    }
    if (!['--before', '--after', '--out'].includes(arg)) throw new Error(`未知参数: ${arg}`);
    const value = argv[i + 1];
    if (!value || value.startsWith('--')) throw new Error(`参数 ${arg} 缺少取值`);
    opts[arg.slice(2)] = value;
    i += 1;
  }
  if (!opts.help && (!opts.before || !opts.after || !opts.out)) {
    throw new Error('必须提供 --before、--after 和 --out');
  }
  return opts;
}

function runKey(run) {
  const vp = run?.viewport;
  return JSON.stringify([run?.engine, vp?.width, vp?.height, run?.layout?.stateKey]);
}

function validLayout(layout) {
  if (!layout || layout.schemaVersion !== LAYOUT_SCHEMA) return '缺少受支持的 layout 证据（旧版或未知版本）';
  if (typeof layout.stateKey !== 'string' || !layout.stateKey) return 'layout.stateKey 缺失';
  if (typeof layout.dataKey !== 'string' || !layout.dataKey) return 'layout.dataKey 缺失';
  for (const field of ['totalItems', 'visibleItems', 'completeItems']) {
    if (!Number.isFinite(layout[field]) || layout[field] < 0) return `layout.${field} 缺失或无效`;
  }
  if (!Number.isFinite(layout.viewport?.scrollY)) return 'layout.viewport.scrollY 缺失或无效';
  if (!Array.isArray(layout.items)) return 'layout.items 缺失或无效';
  if (layout.totalItems !== layout.items.length) return 'layout.totalItems 与 layout.items.length 不一致';
  if (layout.completeItems > layout.visibleItems || layout.visibleItems > layout.totalItems) {
    return 'layout 条目数自相矛盾（要求 completeItems <= visibleItems <= totalItems）';
  }
  const keys = new Set();
  for (const item of layout.items) {
    if (!item || typeof item.key !== 'string' || !item.key) return 'layout.items 中存在缺少 key 的条目';
    if (keys.has(item.key)) return `layout.items 存在重复 key: ${item.key}`;
    keys.add(item.key);
    if (!Number.isFinite(item.top) || !Number.isFinite(item.height)) return `布局条目 ${item.key} 缺少有效 top/height`;
  }
  return null;
}

function indexRuns(report, side, reasons) {
  if (report?.degraded === true || report?.meta?.degraded === true) {
    reasons.push(`${side} 报告标记为 degraded，不能作为完整比较证据`);
  }
  if (!Array.isArray(report?.runs) || report.runs.length === 0) {
    reasons.push(`${side} 报告缺少 runs`);
    return new Map();
  }
  const indexed = new Map();
  for (const run of report.runs) {
    if (run?.skipped) {
      reasons.push(`${side} ${run?.label || runKey(run)} 已跳过${run.reason ? `：${run.reason}` : ''}`);
      continue;
    }
    if (!['chromium', 'webkit'].includes(run?.engine) || !Number.isFinite(run?.viewport?.width) || !Number.isFinite(run?.viewport?.height)) {
      reasons.push(`${side} 存在缺少引擎或视口信息的运行`);
      continue;
    }
    const layoutError = validLayout(run.layout);
    if (layoutError) {
      reasons.push(`${side} ${run.label || runKey(run)}：${layoutError}`);
      continue;
    }
    if (run.viewport.width !== run.layout.viewport.width || run.viewport.height !== run.layout.viewport.height) {
      reasons.push(`${side} ${run.label || runKey(run)} 的运行视口与布局快照视口不一致`);
      continue;
    }
    if (run.selectorError || run.layout.selectorError) {
      reasons.push(`${side} ${run.label || runKey(run)} 存在 selectorError：${run.selectorError || run.layout.selectorError}`);
      continue;
    }
    if (!Array.isArray(run.findings)) {
      reasons.push(`${side} ${run.label || runKey(run)} 缺少 findings`);
      continue;
    }
    const key = runKey(run);
    if (indexed.has(key)) reasons.push(`${side} 存在重复的引擎/视口/状态运行：${run.label || key}`);
    else indexed.set(key, run);
  }
  return indexed;
}

function metricDelta(before, after) {
  return { before, after, delta: after - before };
}

function firstItemTop(layout) {
  if (layout.items.length === 0) return null;
  return Math.min(...layout.items.map((item) => item.top));
}

function meanHeight(items) {
  return items.length ? items.reduce((sum, item) => sum + item.height, 0) / items.length : 0;
}

function actionGeometry(action, item) {
  const relativeTop = (value) => Number.isFinite(value) ? Math.round((value - item.top) * 10) / 10 : null;
  return {
    top: relativeTop(action.top),
    left: Number.isFinite(action.left) ? action.left : null,
    width: Number.isFinite(action.width) ? action.width : null,
    height: Number.isFinite(action.height) ? action.height : null,
    textHeight: Number.isFinite(action.textHeight) ? action.textHeight : null,
    extraHeight: Number.isFinite(action.extraHeight) ? action.extraHeight : null,
  };
}

function compareInteractions(oldItem, newItem, key, needsExplanation, run) {
  const oldActions = oldItem.interactionTargets || [];
  const newActions = newItem.interactionTargets || [];
  const groupByIdentity = (actions) => {
    const groups = new Map();
    for (const action of actions) {
      const identity = typeof action.actionKey === 'string' && action.actionKey ? action.actionKey : null;
      groups.set(identity, [...(groups.get(identity) || []), action]);
    }
    return groups;
  };
  const oldGroups = groupByIdentity(oldActions);
  const newGroups = groupByIdentity(newActions);
  const identities = new Set([...oldGroups.keys(), ...newGroups.keys()]);
  const unpairedOld = [];
  const unpairedNew = [];
  let uncertain = false;
  for (const actionKey of identities) {
    const oldMatches = oldGroups.get(actionKey) || [];
    const newMatches = newGroups.get(actionKey) || [];
    const legacySingleAction = actionKey === null && oldActions.length === 1 && newActions.length === 1;
    if ((actionKey !== null || legacySingleAction) && oldMatches.length === 1 && newMatches.length === 1) {
      const before = actionGeometry(oldMatches[0], oldItem);
      const after = actionGeometry(newMatches[0], newItem);
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        needsExplanation.push({ type: 'interaction-geometry-changed', key, actionKey, before: [before], after: [after], run });
      }
    } else {
      uncertain = true;
      unpairedOld.push(...oldMatches);
      unpairedNew.push(...newMatches);
    }
  }

  if (uncertain) {
    needsExplanation.push({
      type: 'interaction-pairing-uncertain', key, run,
      beforeCount: oldActions.length, afterCount: newActions.length,
    });
    // Geometry still matters when identity cannot be trusted, but it cannot establish
    // which control moved. Keep this aggregate comparison separate from keyed pairs.
    const oldUnpaired = unpairedOld.map((action) => actionGeometry(action, oldItem));
    const newUnpaired = unpairedNew.map((action) => actionGeometry(action, newItem));
    const sortGeometry = (actions) => actions.sort((a, b) => (a.top ?? 0) - (b.top ?? 0) || (a.left ?? 0) - (b.left ?? 0) || (a.width ?? 0) - (b.width ?? 0) || (a.height ?? 0) - (b.height ?? 0));
    const before = sortGeometry(oldUnpaired);
    const after = sortGeometry(newUnpaired);
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      needsExplanation.push({ type: 'interaction-geometry-changed', key, before, after, run });
    }
  }
}

function findingKey(finding) {
  return JSON.stringify([
    finding?.invariant || '', finding?.severity || '', finding?.target || '',
    finding?.ruleType || '', isAxeFinding(finding) ? finding.detail.id : '',
  ]);
}

function isAxeFinding(finding) {
  return finding?.invariant === 'typography-and-contrast' && typeof finding?.detail?.id === 'string';
}

function compareFindings(runPairs, hardFailures, needsExplanation, beforeRuns, afterRuns) {
  const added = [];
  const resolved = [];
  for (const { before: oldRun, after: newRun } of runPairs) {
    const axeComparable = oldRun.axeAvailable === true && newRun.axeAvailable === true;
    const oldFindings = oldRun.findings.filter((finding) => !isAxeFinding(finding) || axeComparable);
    const newFindings = newRun.findings.filter((finding) => !isAxeFinding(finding) || axeComparable);
    const oldCounts = new Map();
    const newCounts = new Map();
    for (const finding of oldFindings) oldCounts.set(findingKey(finding), (oldCounts.get(findingKey(finding)) || 0) + (finding.occurrences || 1));
    for (const finding of newFindings) newCounts.set(findingKey(finding), (newCounts.get(findingKey(finding)) || 0) + (finding.occurrences || 1));
    for (const [key, count] of newCounts) {
      const oldCount = oldCounts.get(key) || 0;
      const newCount = Math.max(0, count - oldCount);
      if (!newCount) continue;
      const finding = newFindings.find((entry) => findingKey(entry) === key);
      const change = { ...finding, count: newCount, run: newRun.label };
      added.push(change);
      if (finding.severity === 'P0' || finding.severity === 'P1') hardFailures.push({ type: 'new-finding', ...change });
      else needsExplanation.push({ type: 'new-finding', ...change });
    }
    for (const [key, count] of oldCounts) {
      const resolvedCount = Math.max(0, count - (newCounts.get(key) || 0));
      if (!resolvedCount) continue;
      const finding = oldFindings.find((entry) => findingKey(entry) === key);
      resolved.push({ ...finding, count: resolvedCount, run: oldRun.label });
    }
  }
  const unresolvedBefore = [...beforeRuns.values()].flatMap((run) => run.findings
    .filter((finding) => finding.severity === 'P0' || finding.severity === 'P1')
    .map((finding) => ({ ...finding, run: run.label })));
  const unresolvedAfter = [...afterRuns.values()].flatMap((run) => run.findings
    .filter((finding) => finding.severity === 'P0' || finding.severity === 'P1')
    .map((finding) => ({ ...finding, run: run.label })));
  return { added, resolved, unresolvedBefore, unresolvedAfter };
}

function compareRun(before, after, needsExplanation) {
  const beforeLayout = before.layout;
  const afterLayout = after.layout;
  const beforeItems = new Map(beforeLayout.items.map((item) => [item.key, item]));
  const afterItems = new Map(afterLayout.items.map((item) => [item.key, item]));
  const items = [];
  for (const [key, oldItem] of beforeItems) {
    const newItem = afterItems.get(key);
    if (!newItem) continue;
    const itemResult = {
      key,
      before: { top: oldItem.top, height: oldItem.height },
      after: { top: newItem.top, height: newItem.height },
      heightDelta: newItem.height - oldItem.height,
    };
    for (const field of GEOMETRY_FIELDS) {
      if (oldItem[field] !== undefined || newItem[field] !== undefined) {
        itemResult[field] = { before: oldItem[field] ?? null, after: newItem[field] ?? null };
      }
    }
    items.push(itemResult);
    for (const field of ['textLineHeights', 'textGaps']) {
      const oldValue = oldItem[field] ?? null;
      const newValue = newItem[field] ?? null;
      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        needsExplanation.push({ type: 'text-geometry-changed', key, field, before: oldValue, after: newValue, run: after.label });
      }
    }
    const relativeTop = (value, itemTop) => Number.isFinite(value) ? Math.round((value - itemTop) * 10) / 10 : value;
    const oldLineTops = Array.isArray(oldItem.textLineTops) ? oldItem.textLineTops.map((value) => relativeTop(value, oldItem.top)) : null;
    const newLineTops = Array.isArray(newItem.textLineTops) ? newItem.textLineTops.map((value) => relativeTop(value, newItem.top)) : null;
    if (JSON.stringify(oldLineTops) !== JSON.stringify(newLineTops)) {
      needsExplanation.push({ type: 'text-geometry-changed', key, field: 'textLineTops', before: oldLineTops, after: newLineTops, run: after.label });
    }
    if (oldItem.precedingGap !== newItem.precedingGap) {
      needsExplanation.push({ type: 'inter-item-text-gap-changed', key, before: oldItem.precedingGap ?? null, after: newItem.precedingGap ?? null, run: after.label });
    }
    compareInteractions(oldItem, newItem, key, needsExplanation, after.label);
    if (itemResult.heightDelta !== 0) {
      needsExplanation.push({ type: itemResult.heightDelta > 0 ? 'item-height-increased' : 'item-height-decreased', key, delta: itemResult.heightDelta, run: after.label });
    }
    if (itemResult.before.top !== itemResult.after.top) {
      needsExplanation.push({ type: 'item-position-changed', key, delta: itemResult.after.top - itemResult.before.top, run: after.label });
    }
  }
  const addedKeys = [...afterItems.keys()].filter((key) => !beforeItems.has(key));
  const removedKeys = [...beforeItems.keys()].filter((key) => !afterItems.has(key));
  for (const key of addedKeys) needsExplanation.push({ type: 'item-added', key, run: after.label });
  for (const key of removedKeys) needsExplanation.push({ type: 'item-removed', key, run: after.label });

  const counts = {};
  for (const field of ['totalItems', 'visibleItems', 'completeItems']) {
    counts[field] = metricDelta(beforeLayout[field], afterLayout[field]);
    if (counts[field].delta !== 0) needsExplanation.push({ type: 'item-count-changed', field, ...counts[field], run: after.label });
  }
  const oldFirst = firstItemTop(beforeLayout);
  const newFirst = firstItemTop(afterLayout);
  const firstTop = oldFirst === null || newFirst === null
    ? { before: oldFirst, after: newFirst, delta: null }
    : metricDelta(oldFirst, newFirst);
  if (firstTop.delta !== null && firstTop.delta !== 0) needsExplanation.push({ type: 'first-item-position-changed', ...firstTop, run: after.label });

  const oldChrome = before.chromeBudget?.firstContentTop;
  const newChrome = after.chromeBudget?.firstContentTop;
  const whitespace = {
    firstContentTop: Number.isFinite(oldChrome) && Number.isFinite(newChrome)
      ? metricDelta(oldChrome, newChrome)
      : { before: Number.isFinite(oldChrome) ? oldChrome : null, after: Number.isFinite(newChrome) ? newChrome : null, delta: null },
  };
  if (whitespace.firstContentTop.delta !== null && whitespace.firstContentTop.delta !== 0) {
    needsExplanation.push({ type: 'critical-whitespace-changed', metric: 'firstContentTop', ...whitespace.firstContentTop, run: after.label });
  }
  const oldMean = meanHeight(beforeLayout.items);
  const newMean = meanHeight(afterLayout.items);
  const mean = metricDelta(oldMean, newMean);
  if (mean.delta !== 0) needsExplanation.push({ type: 'mean-item-height-changed', ...mean, run: after.label });

  return {
    key: { engine: after.engine, viewport: after.viewport, stateKey: afterLayout.stateKey },
    beforeLabel: before.label,
    afterLabel: after.label,
    counts,
    firstItemTop: firstTop,
    whitespace,
    meanItemHeight: mean,
    items,
    addedItemKeys: addedKeys,
    removedItemKeys: removedKeys,
  };
}

export function compareAuditReports(beforeReport, afterReport) {
  const nonComparableReasons = [];
  const beforeRuns = indexRuns(beforeReport, '改造前', nonComparableReasons);
  const afterRuns = indexRuns(afterReport, '改造后', nonComparableReasons);
  if (beforeRuns.size !== afterRuns.size) nonComparableReasons.push('改造前后可用运行数量不同');
  for (const key of beforeRuns.keys()) {
    if (!afterRuns.has(key)) nonComparableReasons.push(`改造后缺少匹配的引擎/视口/状态运行：${key}`);
  }
  for (const key of afterRuns.keys()) {
    if (!beforeRuns.has(key)) nonComparableReasons.push(`改造前缺少匹配的引擎/视口/状态运行：${key}`);
  }

  const needsExplanation = [];
  const hardFailures = [];
  const comparisons = [];
  const pairedRuns = [];
  let axeNotCovered = false;
  const isReportDegraded = beforeReport?.degraded === true || beforeReport?.meta?.degraded === true
    || afterReport?.degraded === true || afterReport?.meta?.degraded === true;
  for (const [key, before] of (isReportDegraded ? [] : beforeRuns)) {
    const after = afterRuns.get(key);
    if (!after) continue;
    const oldAxeAvailable = before.axeAvailable;
    const newAxeAvailable = after.axeAvailable;
    const axeRunLabel = after.label || key;
    const oldHasAxeData = before.findings.some(isAxeFinding);
    const newHasAxeData = after.findings.some(isAxeFinding);
    if (typeof oldAxeAvailable !== 'boolean' || typeof newAxeAvailable !== 'boolean') {
      nonComparableReasons.push(`${axeRunLabel} 缺少明确的 axeAvailable 布尔值，不能判断 axe 告警变化`);
    } else if (oldAxeAvailable !== newAxeAvailable) {
      nonComparableReasons.push(`${axeRunLabel} 改造前后 axeAvailable 不一致，不能判断 axe 告警变化`);
    } else if (!oldAxeAvailable && (oldHasAxeData || newHasAxeData)) {
      nonComparableReasons.push(`${axeRunLabel} axeAvailable 为 false，但报告仍包含 axe 告警数据`);
    } else if (!oldAxeAvailable) {
      axeNotCovered = true;
    }
    if (before.layout.dataKey !== after.layout.dataKey) {
      nonComparableReasons.push(`${after.label || key} 内容集合不同（dataKey 不匹配）`);
      continue;
    }
    const beforeKeys = [...before.layout.items.map((item) => item.key)].sort();
    const afterKeys = [...after.layout.items.map((item) => item.key)].sort();
    if (JSON.stringify(beforeKeys) !== JSON.stringify(afterKeys)) {
      nonComparableReasons.push(`${after.label || key} 内容 key 集合不同`);
      continue;
    }
    if (before.layout.viewport.scrollY !== after.layout.viewport.scrollY) {
      nonComparableReasons.push(`${after.label || key} 滚动位置不同，无法比较布局位置`);
      continue;
    }
    pairedRuns.push({ before, after });
    comparisons.push(compareRun(before, after, needsExplanation));
  }
  const findingChanges = compareFindings(pairedRuns, hardFailures, needsExplanation, beforeRuns, afterRuns);
  const status = nonComparableReasons.length ? 'non-comparable' : 'comparable';
  return {
    schemaVersion: 'comparison-v1',
    generatedAt: new Date().toISOString(),
    status,
    conclusion: status === 'non-comparable'
      ? '证据不完整或不匹配，不能判断改造前后的变化。'
      : hardFailures.length
        ? `发现新增 P0/P1，需处理后再评估。${axeNotCovered ? 'axe 未覆盖。' : ''}`
        : axeNotCovered
          ? '证据可比较。axe 未覆盖。该结果不构成设计合规结论。'
          : '证据可比较；该结果不构成设计合规结论。',
    hardFailures,
    unresolvedBeforeFindings: findingChanges.unresolvedBefore,
    unresolvedAfterFindings: findingChanges.unresolvedAfter,
    findingChanges: { added: findingChanges.added, resolved: findingChanges.resolved },
    needsExplanation,
    nonComparableReasons,
    comparisons,
  };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`${error.message}\n\n${formatUsage()}`);
    process.exitCode = 2;
    return;
  }
  if (opts.help) {
    console.log(formatUsage());
    return;
  }
  let result;
  try {
    result = compareAuditReports(readJson(opts.before), readJson(opts.after));
  } catch (error) {
    console.error(`无法读取审计报告：${error.message}`);
    process.exitCode = 2;
    return;
  }
  fs.mkdirSync(path.resolve(opts.out), { recursive: true });
  const outputPath = path.join(path.resolve(opts.out), '05-comparison.json');
  fs.writeFileSync(outputPath, `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify({ outputPath, status: result.status, hardFailureCount: result.hardFailures.length }));
  if (result.status === 'non-comparable') process.exitCode = 2;
  else if (result.hardFailures.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
