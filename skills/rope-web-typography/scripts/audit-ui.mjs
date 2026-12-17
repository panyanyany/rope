#!/usr/bin/env node

/**
 * audit-ui.mjs — 通用多端多引擎 UI 排版与布局体检脚本（零业务耦合，随技能分发）。
 *
 * 能力：
 * 1. 自动在 Chromium（桌面 + 移动）与 WebKit（移动）采集截图与完整 DOM 几何/样式快照；
 * 2. 通过纯函数 `analyzeAuditSnapshot` 检测 7 类机械不变量问题，输出结构化 JSON（01-audit-metrics.json）；
 * 3. 环境缺失 Playwright、WebKit 或 axe-core 时安全降级并显式记录原因。
 */

import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { collectLayoutMetrics, analyzeLayoutMetrics } from './layout-metrics.mjs';

/** Translate the inferred first content item's document coordinate to viewport coordinates. */
export function inferFirstContentTop(layout) {
  const firstItem = layout?.items?.[0];
  if (!Number.isFinite(firstItem?.top)) return null;
  return firstItem.top - (Number.isFinite(layout?.viewport?.scrollY) ? layout.viewport.scrollY : 0);
}

/** 打印命令行帮助信息。 */
export function formatUsage() {
  return `audit-ui — 通用 UI 排版与布局体检工具（桌面 Chromium + 移动 Chromium/WebKit）

用法：
  node audit-ui.mjs --url <页面地址> [选项]

选项：
  --url <url>                待检测目标 URL（必填）
  --out <dir>                产物输出目录（默认: .rope/ui-reviews/audit-output）
  --desktop <WxH>            桌面视口尺寸（默认: 1366x900）
  --mobile <WxH>             移动视口尺寸（默认: 390x844）
  --cookie <name=value>      请求注入的 Cookie（可重复传参）
  --header <Key:Value>       请求注入的 HTTP Header（可重复传参）
  --wait-selector <css>      截图前等待出现的选择器
  --wait-ms <ms>             页面稳定后额外等待毫秒数（默认: 400）
  --content-selector <css>   主内容条目选择器（默认自动推断；用于首屏 Chrome 占比与布局指标测算）
  --skip-webkit              跳过 WebKit 移动抽检
  --playwright-path <path>   指定 playwright / playwright-core 模块路径
  --chromium-path <path>     指定 Chromium 可执行文件路径
  --webkit-path <path>       指定 WebKit 可执行文件路径
  -h, --help                 显示此帮助信息
`;
}

/** 解析命令行参数。 */
export function parseCliArgs(argv) {
  const opts = {
    url: '',
    out: '.rope/ui-reviews/audit-output',
    desktop: '1366x900',
    mobile: '390x844',
    cookies: [],
    headers: {},
    waitSelector: '',
    waitMs: 400,
    contentSelector: '',
    skipWebkit: false,
    playwrightPath: process.env.PLAYWRIGHT_MODULE || '',
    chromiumPath: '',
    webkitPath: '',
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      opts.help = true;
      continue;
    }
    if (arg === '--skip-webkit') {
      opts.skipWebkit = true;
      continue;
    }
    const next = argv[i + 1];
    if (!next) {
      throw new Error(`参数 ${arg} 缺少取值`);
    }
    switch (arg) {
      case '--url':
        opts.url = next;
        i += 1;
        break;
      case '--out':
        opts.out = next;
        i += 1;
        break;
      case '--desktop':
        opts.desktop = next;
        i += 1;
        break;
      case '--mobile':
        opts.mobile = next;
        i += 1;
        break;
      case '--cookie': {
        const eqIdx = next.indexOf('=');
        if (eqIdx <= 0) throw new Error(`Cookie 格式应为 name=value，实际为: ${next}`);
        opts.cookies.push({ name: next.slice(0, eqIdx), value: next.slice(eqIdx + 1) });
        i += 1;
        break;
      }
      case '--header': {
        const colonIdx = next.indexOf(':');
        if (colonIdx <= 0) throw new Error(`Header 格式应为 Key:Value，实际为: ${next}`);
        opts.headers[next.slice(0, colonIdx).trim()] = next.slice(colonIdx + 1).trim();
        i += 1;
        break;
      }
      case '--wait-selector':
        opts.waitSelector = next;
        i += 1;
        break;
      case '--wait-ms': {
        const parsed = Number(next);
        if (!Number.isFinite(parsed) || parsed < 0) {
          throw new Error(`--wait-ms 必须为非负数字，实际为: ${next}`);
        }
        opts.waitMs = parsed;
        i += 1;
        break;
      }
      case '--content-selector':
        opts.contentSelector = next;
        i += 1;
        break;
      case '--playwright-path':
        opts.playwrightPath = next;
        i += 1;
        break;
      case '--chromium-path':
        opts.chromiumPath = next;
        i += 1;
        break;
      case '--webkit-path':
        opts.webkitPath = next;
        i += 1;
        break;
      default:
        throw new Error(`未知参数: ${arg}`);
    }
  }

  return opts;
}

/** 解析形如 1366x900 的视口尺寸字符串。 */
export function parseViewport(raw) {
  const match = String(raw).trim().match(/^(\d+)x(\d+)$/i);
  if (!match) {
    throw new Error(`视口格式无效，期望 WxH（如 390x844），实际为: ${raw}`);
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

/** 将 rgb/rgba 字符串解析为带透明度的通道值；解析失败返回 null。 */
export function parseCssColor(colorStr) {
  if (!colorStr) return null;
  const match = String(colorStr)
    .trim()
    .match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (!match) return null;
  return {
    r: Math.max(0, Math.min(255, Number(match[1]))),
    g: Math.max(0, Math.min(255, Number(match[2]))),
    b: Math.max(0, Math.min(255, Number(match[3]))),
    a: match[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(match[4]))),
  };
}

/** Alpha 合成前景色到不透明背景色上。 */
export function compositeOver(fg, bg) {
  const a = fg.a ?? 1;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

/** 计算 WCAG 2.2 相对亮度。 */
function relativeLuminance(rgb) {
  const toLinear = (c) => {
    const srgb = c / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/** 计算前景色与背景色的 WCAG 对比度。 */
export function computeContrastRatio(fgColor, bgColor) {
  const fg = typeof fgColor === 'string' ? parseCssColor(fgColor) : fgColor;
  const bg = typeof bgColor === 'string' ? parseCssColor(bgColor) : bgColor;
  if (!fg || !bg) return null;
  const solidBg = bg.a < 1 ? compositeOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const solidFg = fg.a < 1 ? compositeOver(fg, solidBg) : fg;
  const l1 = relativeLuminance(solidFg);
  const l2 = relativeLuminance(solidBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/**
 * 纯函数不变量分析器：对单个引擎+视口采集的 DOM 快照执行 7 类排版与交互不变量检查。
 * 返回标准化的 findings 列表与统计摘要，支持 Node 单测直接验证。
 */
export function analyzeAuditSnapshot(snapshot, options = {}) {
  const rawFindings = [];
  const vpWidth = snapshot?.viewport?.width ?? 0;
  const vpHeight = snapshot?.viewport?.height ?? 0;
  const isMobile = vpWidth > 0 && vpWidth <= (options.mobileMaxWidth ?? 768);

  const pushFinding = (invariant, severity, message, target = '', detail = undefined, ruleType = 'heuristic') => {
    rawFindings.push({
      invariant,
      severity,
      ruleType,
      message,
      ...(target ? { target } : {}),
      ...(detail !== undefined ? { detail } : {}),
    });
  };

  // 1. 横向溢出（P0）
  const docEl = snapshot?.overflow?.docEl;
  const mainEl = snapshot?.overflow?.main;
  if (docEl && docEl.scrollWidth > docEl.clientWidth + 1) {
    pushFinding(
      'horizontal-overflow',
      'P0',
      `文档根节点发生横向溢出（scrollWidth=${docEl.scrollWidth} > clientWidth=${docEl.clientWidth}）`,
      'html',
      docEl,
      'hard'
    );
  }
  if (mainEl && mainEl.scrollWidth > mainEl.clientWidth + 1) {
    pushFinding(
      'horizontal-overflow',
      'P0',
      `<main> 容器发生横向溢出（scrollWidth=${mainEl.scrollWidth} > clientWidth=${mainEl.clientWidth}）`,
      'main',
      mainEl,
      'hard'
    );
  }
  for (const item of snapshot?.overflow?.protrudingElements ?? []) {
    pushFinding(
      'horizontal-overflow',
      'P0',
      `可见元素右缘越过视口边界（right=${item.right} > viewportWidth=${vpWidth}）`,
      item.selector || item.text || 'element',
      item,
      'hard'
    );
  }

  // 2. 跨引擎原生表单一致性（advisory: <select> appearance；P1: 同排表单高度差）
  for (const sel of snapshot?.forms?.selects ?? []) {
    const app = String(sel.appearance || '').toLowerCase();
    const wkApp = String(sel.webkitAppearance || '').toLowerCase();
    const hasNativeApp = (app && app !== 'none') || (wkApp && wkApp !== 'none');
    if (hasNativeApp) {
      pushFinding(
        'form-control-consistency',
        'advisory',
        `<select> 未重置 appearance: none，易在 WebKit 下显示原生双箭头或高度塌陷`,
        sel.selector || sel.label || 'select',
        { appearance: sel.appearance, webkitAppearance: sel.webkitAppearance }
      );
    }
  }
  const controls = snapshot?.forms?.rowControls ?? [];
  const reportedRowPairs = new Set();
  for (let i = 0; i < controls.length; i += 1) {
    for (let j = i + 1; j < controls.length; j += 1) {
      const a = controls[i];
      const b = controls[j];
      if (!a.rect || !b.rect) continue;
      if (a.containerId && b.containerId && a.containerId !== b.containerId) continue;
      const aCenter = a.rect.top + a.rect.height / 2;
      const bCenter = b.rect.top + b.rect.height / 2;
      const centerAligned = Math.abs(aCenter - bCenter) <= 0.5;
      if (!centerAligned && Math.abs(a.rect.top - b.rect.top) <= 8 && Math.abs(a.rect.height - b.rect.height) > 2) {
        const diff = Math.abs(a.rect.height - b.rect.height);
        const key = `${a.selector || a.label}|${b.selector || b.label}`;
        if (reportedRowPairs.has(key)) continue;
        reportedRowPairs.add(key);
        pushFinding(
          'form-control-consistency',
          'P1',
          `同排控件顶边接近但高度不同（${a.rect.height}px vs ${b.rect.height}px，差值 ${Math.round(diff * 10) / 10}px）；请结合基线和实际布局核对`,
          key,
          { a: a.rect, b: b.rect },
          'heuristic'
        );
      }
    }
  }

  // 3. WCAG 2.2 AA 触控目标尺寸与间距；44px 仅作移动端主要操作建议。
  {
    const targets = (snapshot?.touchTargets ?? []).filter((t) => t.rect && t.rect.width > 0 && t.rect.height > 0);
    const hasCoordinates = (r) => (Number.isFinite(r.left) || Number.isFinite(r.x) || Number.isFinite(r.right)) &&
      (Number.isFinite(r.top) || Number.isFinite(r.y) || Number.isFinite(r.bottom));
    const rectOf = (r) => ({
      left: r.left ?? r.x ?? (r.right - r.width), top: r.top ?? r.y ?? (r.bottom - r.height),
      right: r.right ?? ((r.left ?? r.x) + r.width),
      bottom: r.bottom ?? ((r.top ?? r.y) + r.height),
      width: r.width, height: r.height,
    });
    const spacingCircleOverlaps = (small, other) => {
      const a = rectOf(small.rect);
      const b = rectOf(other.rect);
      const ax = (a.left + a.right) / 2;
      const ay = (a.top + a.bottom) / 2;
      const otherUndersized = b.width < 24 || b.height < 24;
      if (otherUndersized) {
        const bx = (b.left + b.right) / 2;
        const by = (b.top + b.bottom) / 2;
        if (Math.hypot(ax - bx, ay - by) < 24) return true;
      }
      const nearestX = Math.max(b.left, Math.min(ax, b.right));
      const nearestY = Math.max(b.top, Math.min(ay, b.bottom));
      return Math.hypot(ax - nearestX, ay - nearestY) < 12;
    };
    const targetsOverlap = (aTarget, bTarget) => {
      const a = rectOf(aTarget.rect);
      const b = rectOf(bTarget.rect);
      return Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
        Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
    };
    targets.forEach((target, index) => {
      const width = target.rect.width;
      const height = target.rect.height;
      const undersized = width < 24 || height < 24;
      const overlaps = targets
        .map((other, otherIndex) => ({ other, otherIndex }))
        .filter(({ otherIndex }) => otherIndex !== index)
        .filter(({ other }) => hasCoordinates(target.rect) && hasCoordinates(other.rect))
        .filter(({ other }) => spacingCircleOverlaps(target, other));
      const actualOverlaps = targets
        .map((other, otherIndex) => ({ other, otherIndex }))
        .filter(({ otherIndex }) => otherIndex > index)
        .filter(({ other }) => hasCoordinates(target.rect) && hasCoordinates(other.rect))
        .filter(({ other }) => targetsOverlap(target, other));
      const subject = target.selector || target.label || target.tag;
      const exceptionCandidate = target.isInlineParagraphLink || target.hasEquivalentTarget || target.uaControlled || target.isEssential;
      const exceptionHint = exceptionCandidate
        ? '文本链接、等价目标、用户代理控件或必要目标例外需要人工核查'
        : '';
      if (undersized && overlaps.length > 0 && !exceptionCandidate) {
        pushFinding(
          'touch-target-size', 'P1',
          `点击目标小于 WCAG 2.2 AA 的 24×24 CSS px，且 24px 间距圆与其他目标相交（实测 ${Math.round(width)}×${Math.round(height)}px）`,
          subject, { rect: target.rect, spacingOverlaps: overlaps.map(({ other }) => other.selector || other.label || other.tag) }, 'hard'
        );
      } else if (undersized) {
        const spacingStatus = !hasCoordinates(target.rect) || overlaps.length
          ? '坐标不足或几何间距未满足例外条件'
          : '当前几何未发现间距圆相交';
        pushFinding(
          'touch-target-spacing-review', 'advisory',
          `目标小于 24×24 CSS px；${exceptionCandidate ? exceptionHint : spacingStatus}，需人工核查，不据此判断合规`,
          subject, { rect: target.rect, spacingExceptionCandidate: hasCoordinates(target.rect) && !overlaps.length, exceptionCandidate }, 'heuristic'
        );
      }
      if (actualOverlaps.length > 0) {
        pushFinding(
          'touch-target-overlap', 'advisory',
          `点击目标的实际边界与其他点击目标重叠，需核对遮挡与点击归属`, subject,
          { rect: target.rect, overlaps: actualOverlaps.map(({ other }) => other.selector || other.label || other.tag) }, 'heuristic'
        );
      }
      if (isMobile && (width < 44 || height < 44) && target.isPrimaryAction && !target.inDenseList && !target.isCompact && target.tag !== 'a' && !target.isLink && !target.isInlineParagraphLink && !target.isTab) {
        pushFinding(
          'touch-target-comfort', 'advisory',
          `点击目标小于 44×44 CSS px；44px 是经验舒适度参考值，不是 WCAG 2.2 AA 底线`,
          subject, { rect: target.rect }, 'heuristic'
        );
      }
      if (target.hasVisibleBorder && height >= 36 && !target.isTab && (target.inDenseList || target.isCompact)) {
        pushFinding(
          'touch-and-pill-proportion', 'advisory',
          `紧凑语义列表中的带框目标可考虑分离热区与视觉外壳`, subject, target.rect, 'heuristic'
        );
      }
    });
  }

  // 4. 移动端首屏 Chrome 高度占比（advisory 启发式线索）
  const firstContentTop = snapshot?.chromeBudget?.firstContentTop;
  if (isMobile && typeof firstContentTop === 'number' && vpHeight > 0) {
    const ratio = firstContentTop / vpHeight;
    if (ratio > 0.5) {
      pushFinding(
        'mobile-chrome-budget',
        'advisory',
        `移动首屏非内容区占比过高（主内容起始 top=${Math.round(firstContentTop)}px，占视口 ${Math.round(ratio * 100)}% > 50%）`,
        'mobile-first-screen',
        { firstContentTop, viewportHeight: vpHeight, ratio: Math.round(ratio * 1000) / 1000 }
      );
    } else if (ratio > 0.45) {
      pushFinding(
        'mobile-chrome-budget',
        'advisory',
        `移动首屏非内容区偏高（主内容起始 top=${Math.round(firstContentTop)}px，占视口 ${Math.round(ratio * 100)}% > 45%）`,
        'mobile-first-screen',
        { firstContentTop, viewportHeight: vpHeight, ratio: Math.round(ratio * 1000) / 1000 }
      );
    }
  }

  // 5. 移动端折行孤悬行（advisory 启发式线索）
  if (isMobile) {
    for (const row of snapshot?.orphanRows ?? []) {
      const containerWidth = row.containerWidth || vpWidth;
      if (containerWidth <= 0) continue;
      const usedRatio = row.usedSpan / containerWidth;
      const maxVoidRatio = Math.max(row.leftVoid || 0, row.rightVoid || 0) / containerWidth;
      if (usedRatio < 0.5 && maxVoidRatio >= 0.45) {
        pushFinding(
          'orphan-wrapped-row',
          'advisory',
          `工具栏折行产生孤悬行（该行仅占容器宽度 ${Math.round(usedRatio * 100)}%，单侧空白达 ${Math.round(maxVoidRatio * 100)}%）`,
          row.selector || row.text || 'wrapped-row',
          row
        );
      }
    }
  }

  // 6. 排印（字阶、等宽数字、孤字）与对比度
  for (const textItem of snapshot?.typography?.microFonts ?? []) {
    pushFinding(
      'typography-and-contrast',
      'P2',
      `字号小于经验参考值 12px（${textItem.fontSize}px），请结合阅读任务和缩放检查`,
      textItem.selector || textItem.text || 'text',
      textItem,
      'heuristic'
    );
  }
  for (const primary of snapshot?.typography?.smallCjkPrimary ?? []) {
    pushFinding(
      'typography-and-contrast',
      'P1',
      `中文正文或条目标题字号低于经验参考值 14px（${primary.fontSize}px），请结合实际阅读检查`,
      primary.selector || primary.text || 'cjk-primary',
      primary,
      'heuristic'
    );
  }
  for (const num of snapshot?.typography?.nonTabularNumbers ?? []) {
    pushFinding(
      'typography-and-contrast',
      'P2',
      `统计数字未启用 tabular-nums 等宽对齐`,
      num.selector || num.text || 'number',
      num,
      'heuristic'
    );
  }
  if (isMobile) {
    for (const widow of snapshot?.typography?.mobileWidows ?? []) {
      const detailText =
        widow.firstLineWidth > 0 && typeof widow.lastLineWidth === 'number'
          ? `末行宽度占比: ${Math.round((widow.lastLineWidth / widow.firstLineWidth) * 100)}%（${widow.lastLineWidth}px / ${widow.firstLineWidth}px）`
          : `末行: "${widow.lastLineText || (widow.lastLineChars ? `${widow.lastLineChars} 字符` : '极短末行')}"`;
      pushFinding(
        'typography-and-contrast',
        'advisory',
        `窄屏多行文案出现末尾孤字或孤数换行（${detailText}）`,
        widow.selector || widow.text || 'widow',
        widow
      );
    }
  }
  for (const contrastItem of snapshot?.contrast ?? []) {
    if (contrastItem.kind === 'border') {
      if (contrastItem.ratio < 3 && (contrastItem.bgContrast === null || contrastItem.bgContrast < 3)) {
        pushFinding(
          'typography-and-contrast',
          'P1',
          `交互控件边框对比度低于 WCAG AA 非文本 3.0:1 门槛（实测 ${contrastItem.ratio}:1）`,
          contrastItem.selector || contrastItem.label || 'control-border',
          contrastItem,
          'hard'
        );
      }
    } else {
      const minRatio = contrastItem.isLargeText ? 3 : 4.5;
      if (contrastItem.ratio < minRatio) {
        pushFinding(
          'typography-and-contrast',
          'P0',
          `${contrastItem.kind === 'placeholder' ? '占位符' : '文本'}对比度低于 WCAG AA ${minRatio}:1 门槛（实测 ${contrastItem.ratio}:1）`,
          contrastItem.selector || contrastItem.text || 'text',
          contrastItem,
          'hard'
        );
      }
    }
  }
  for (const axeViolation of snapshot?.axeViolations ?? []) {
    pushFinding(
      'typography-and-contrast',
      axeViolation.impact === 'critical' || axeViolation.impact === 'serious' ? 'P0' : 'P1',
      `axe-core 无障碍违规 [${axeViolation.id}]: ${axeViolation.help}`,
      axeViolation.target || axeViolation.id,
      axeViolation,
      'hard'
    );
  }

  // 7. z-index 经验线索；层级值不能单独证明实际遮挡。
  const maxStickyZ = snapshot?.layering?.maxStickyZ ?? 0;
  for (const dialog of snapshot?.layering?.dialogs ?? []) {
    const rawZ = String(dialog.zIndex ?? 'auto');
    const numericZ = rawZ === 'auto' ? 0 : Number(rawZ);
    const defaultTarget = dialog.kind === 'menu' ? '[role="menu"]' : '[role="dialog"]';
    if (rawZ === 'auto' || !Number.isFinite(numericZ) || numericZ <= maxStickyZ) {
      pushFinding(
        'z-index-layering',
        'P0',
        `浮层或弹窗 z-index (${rawZ}) 未高于粘性定位元素最高层级 (${maxStickyZ})；可能存在覆盖，需核对实际遮挡`,
        dialog.selector || dialog.label || defaultTarget,
        { dialogZ: rawZ, maxStickyZ, kind: dialog.kind || 'dialog' },
        'heuristic'
      );
    } else if (dialog.kind !== 'menu' && numericZ < 50) {
      pushFinding(
        'z-index-layering',
        'advisory',
        `浮层或弹窗 z-index (${rawZ}) 低于经验参考值 50；请核对项目约定及实际层级`,
        dialog.selector || dialog.label || defaultTarget,
        { dialogZ: rawZ, maxStickyZ, kind: dialog.kind || 'dialog' },
        'heuristic'
      );
    }
  }

  // 按相同 (invariant, severity, target, message) 去重合并并累计 occurrences
  const dedupMap = new Map();
  for (const item of rawFindings) {
    const key = `${item.invariant}|${item.severity}|${item.ruleType}|${item.target || ''}|${item.message}`;
    const existing = dedupMap.get(key);
    if (existing) {
      existing.occurrences += 1;
    } else {
      dedupMap.set(key, { ...item, occurrences: 1 });
    }
  }
  const findings = Array.from(dedupMap.values());

  const summary = {
    P0: findings.filter((f) => f.severity === 'P0').length,
    P1: findings.filter((f) => f.severity === 'P1').length,
    P2: findings.filter((f) => f.severity === 'P2').length,
    advisory: findings.filter((f) => f.severity === 'advisory').length,
    total: findings.length,
  };

  return { findings, summary };
}

/** 从本机 Node/npx/环境变量中动态定位 playwright 模块。 */
function resolvePlaywrightModule(customPath) {
  if (customPath) {
    const resolved = path.resolve(customPath);
    try {
      return createRequire(import.meta.url)(resolved);
    } catch (err) {
      throw new Error(
        `指定的 Playwright 模块路径无效 (${resolved}): ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const cwdRequire = createRequire(path.join(process.cwd(), 'package.json'));
  for (const pkgName of ['playwright', 'playwright-core']) {
    try {
      return cwdRequire(pkgName);
    } catch {
      // 尝试全局缓存目录
    }
  }

  const npxRoot = path.join(os.homedir(), '.npm', '_npx');
  if (fs.existsSync(npxRoot)) {
    const dirs = fs
      .readdirSync(npxRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(npxRoot, d.name))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    for (const dir of dirs) {
      for (const pkgName of ['playwright', 'playwright-core']) {
        const modPath = path.join(dir, 'node_modules', pkgName);
        if (fs.existsSync(modPath)) {
          try {
            return createRequire(import.meta.url)(modPath);
          } catch {
            // 继续尝试其余 npx 缓存目录
          }
        }
      }
    }
  }

  throw new Error(
    '未找到 playwright 或 playwright-core 模块。请通过 --playwright-path 或 PLAYWRIGHT_MODULE 指定路径。'
  );
}

/** 扫描 Playwright 默认浏览器缓存目录中的可执行文件作为降级路径。 */
function findCachedExecutable(engineType) {
  const cacheRoot =
    process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  if (!fs.existsSync(cacheRoot)) return null;

  const entries = fs.readdirSync(cacheRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  const byDescRevision = (prefix) =>
    entries
      .filter((d) => d.name.startsWith(prefix))
      .sort((a, b) => {
        const numA = Number(a.name.split('-').pop()) || 0;
        const numB = Number(b.name.split('-').pop()) || 0;
        return numB - numA;
      });

  if (engineType === 'chromium') {
    const relPaths = [
      ['chromium_headless_shell-', 'chrome-headless-shell-linux64/chrome-headless-shell'],
      ['chromium_headless_shell-', 'chrome-headless-shell-linux/chrome-headless-shell'],
      ['chromium_headless_shell-', 'chrome-headless-shell-mac-arm64/chrome-headless-shell'],
      ['chromium_headless_shell-', 'chrome-headless-shell-mac-x64/chrome-headless-shell'],
      ['chromium-', 'chrome-linux64/chrome'],
      ['chromium-', 'chrome-linux/chrome'],
      ['chromium-', 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'],
    ];
    for (const [prefix, rel] of relPaths) {
      for (const dir of byDescRevision(prefix)) {
        const full = path.join(cacheRoot, dir.name, rel);
        if (fs.existsSync(full)) return full;
      }
    }
  }

  if (engineType === 'webkit') {
    for (const dir of byDescRevision('webkit-')) {
      const sh = path.join(cacheRoot, dir.name, 'pw_run.sh');
      if (fs.existsSync(sh)) return sh;
    }
  }

  return null;
}

/** 启动指定引擎的 headless 浏览器，找不到默认包时自动回退本机 Playwright 缓存。 */
async function launchEngine(pw, engineType, explicitPath) {
  const launcher = pw[engineType];
  if (!launcher) {
    throw new Error(`当前 playwright 包未导出引擎: ${engineType}`);
  }
  if (explicitPath) {
    return launcher.launch({ headless: true, executablePath: explicitPath });
  }
  try {
    return await launcher.launch({ headless: true });
  } catch (firstErr) {
    const fallback = findCachedExecutable(engineType);
    if (!fallback) throw firstErr;
    return launcher.launch({ headless: true, executablePath: fallback });
  }
}

/** 在浏览器页面上下文中采集完整 DOM 几何、排印、表单与对比度原始快照。 */
async function collectPageSnapshot(page, contentSelector) {
  return page.evaluate((contentSel) => {
    const vpWidth = window.innerWidth;
    const vpHeight = window.innerHeight;
    const docEl = document.documentElement;
    const main = document.querySelector('main');

    const parseColor = (str) => {
      if (!str) return null;
      const m = str
        .trim()
        .match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
      if (!m) return null;
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] === undefined ? 1 : Number(m[4]),
      };
    };

    const comp = (fg, bg) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });

    const effectiveBg = (el) => {
      const chain = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const bg = parseColor(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.01) chain.push(bg);
        cur = cur.parentElement;
      }
      let out = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = chain.length - 1; i >= 0; i -= 1) {
        out = comp(chain[i], out);
      }
      return out;
    };

    const lum = (c) => {
      const f = (v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };

    const contrastRatio = (fg, bg) => {
      const solidFg = fg.a < 1 ? comp(fg, bg) : fg;
      const l1 = lum(solidFg);
      const l2 = lum(bg);
      return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
    };

    const selectorHint = (el) => {
      if (!el || !el.tagName) return '';
      const tag = el.tagName.toLowerCase();
      if (el.id) return `${tag}#${el.id}`;
      const label = el.getAttribute?.('aria-label');
      if (label) return `${tag}[aria-label="${label.slice(0, 32)}"]`;
      const cls =
        typeof el.className === 'string'
          ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')
          : '';
      return cls ? `${tag}.${cls}` : tag;
    };

    const isBoxRendered = (el, allowOpacityZero = false) => {
      if (!el || el.closest('[hidden]')) return false;
      // 跳过未展开 <details> 内部节点（现代浏览器通过 content-visibility: hidden 隐藏，rect 仍非零）
      let d = el.closest('details');
      while (d) {
        if (!d.open) {
          const sum = d.querySelector(':scope > summary');
          if (!sum || !sum.contains(el)) return false;
        }
        d = d.parentElement ? d.parentElement.closest('details') : null;
      }
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') return false;
      if (!allowOpacityZero && parseFloat(s.opacity || '1') <= 0.02) return false;
      const rects = el.getClientRects();
      if (!rects || rects.length === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5;
    };

    const inHorizontalScroller = (el) => {
      let cur = el.parentElement;
      while (cur && cur !== document.body) {
        const ox = getComputedStyle(cur).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && cur.scrollWidth > cur.clientWidth + 1) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const toRect = (r) => ({
      top: Math.round(r.top * 10) / 10,
      left: Math.round(r.left * 10) / 10,
      right: Math.round(r.right * 10) / 10,
      bottom: Math.round(r.bottom * 10) / 10,
      width: Math.round(r.width * 10) / 10,
      height: Math.round(r.height * 10) / 10,
    });

    // 1. 溢出探测
    const protrudingElements = [];
    for (const el of document.querySelectorAll('main *, header *')) {
      if (!isBoxRendered(el, true)) continue;
      if (inHorizontalScroller(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > vpWidth + 1.5 && r.left < vpWidth) {
        protrudingElements.push({
          selector: selectorHint(el),
          right: Math.round(r.right * 10) / 10,
          text: (el.textContent || '').trim().slice(0, 30),
        });
        if (protrudingElements.length >= 10) break;
      }
    }

    // 2. 全量 <select> 与同排表单控件高度采样
    const selects = [];
    for (const sel of document.querySelectorAll('select')) {
      if (!isBoxRendered(sel, true)) continue;
      const s = getComputedStyle(sel);
      selects.push({
        selector: selectorHint(sel),
        label: sel.getAttribute('aria-label') || '',
        appearance: s.appearance || '',
        webkitAppearance: s.webkitAppearance || '',
      });
    }

    const directTextOf = (el) =>
      Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent || '')
        .join('')
        .trim();

    /** 识别带单层可见边框的复合交互控件容器（如分段切换器、步进日期选择器）。 */
    const findCompositeControl = (el) => {
      let cur = el.parentElement;
      for (let depth = 0; depth < 3 && cur && cur !== document.body; depth += 1) {
        if (cur.matches('header, nav, main, section, article, ul, ol, form, table, [role="tablist"], [role="dialog"]')) {
          break;
        }
        const s = getComputedStyle(cur);
        const bw = parseFloat(s.borderTopWidth || '0');
        if (bw >= 1 && s.borderTopStyle !== 'none') {
          const r = cur.getBoundingClientRect();
          if (r.height >= 28 && r.height <= 56) {
            const count = Array.from(cur.querySelectorAll('button, select, input:not([type="hidden"]), [role="button"]')).filter(
              (n) => isBoxRendered(n, n.tagName === 'SELECT')
            ).length;
            if (count >= 2) return cur;
          }
        }
        cur = cur.parentElement;
      }
      return null;
    };

    const rowControls = [];
    const toolbarParents = new Map();
    const seenCompositeControls = new Set();
    let cid = 0;
    const controlSel =
      'select, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), button:not([role="tab"])';
    for (const el of document.querySelectorAll(controlSel)) {
      if (el.closest('table, aside, [role="dialog"], article')) continue;
      if (!isBoxRendered(el, el.tagName === 'SELECT')) continue;
      const compBox = findCompositeControl(el);
      if (compBox) {
        if (seenCompositeControls.has(compBox)) continue;
        seenCompositeControls.add(compBox);
      } else if (parseFloat(getComputedStyle(el).opacity || '1') <= 0.02) {
        continue;
      }
      const repEl = compBox || el;
      const p1 = repEl.parentElement;
      const groupParent = p1 && p1.children.length <= 2 ? p1.parentElement : p1;
      let containerId = '';
      if (groupParent) {
        if (!toolbarParents.has(groupParent)) {
          cid += 1;
          toolbarParents.set(groupParent, `grp-${cid}`);
        }
        containerId = toolbarParents.get(groupParent);
      }
      rowControls.push({
        selector: selectorHint(repEl),
        label: repEl.getAttribute('aria-label') || (repEl.textContent || '').trim().slice(0, 20),
        containerId,
        rect: toRect(repEl.getBoundingClientRect()),
      });
    }

    // 3. 触控热区与带框标签尺寸
    // Density follows list semantics or an explicit declaration. Row count
    // never changes the WCAG target-size threshold.

    const touchTargets = [];
    for (const el of document.querySelectorAll('header a[href], header button, header [role="button"], header [role="link"], main a[href], main button, main input:not([type="hidden"]), main select, main summary, main [role="button"], main [role="link"]')) {
      if (el.closest('[aria-hidden="true"]')) continue;
      if (!isBoxRendered(el, el.tagName === 'SELECT')) continue;
      if (el.tagName === 'SELECT' && parseFloat(getComputedStyle(el).opacity || '1') <= 0.02) continue;
      const s = getComputedStyle(el);
      const borderW = parseFloat(s.borderTopWidth || '0');
      const hasVisibleBorder = borderW >= 1 && s.borderTopStyle !== 'none';
      const inPara = Boolean(el.closest('p')) && el.tagName === 'A';
      const listRow = el.closest('article, tr, [role="listitem"]') || el.closest('li');
      const listContainer = listRow?.parentElement;
      const inSemanticList = Boolean(listContainer && /^(UL|OL|TBODY)$/.test(listContainer.tagName)) ||
        Boolean(listContainer?.getAttribute('role') === 'list');
      const densityDeclaration = el.closest('[data-density]')?.getAttribute('data-density') ||
        listRow?.getAttribute('data-density') || '';
      const isCompact = densityDeclaration === 'compact' || densityDeclaration === 'dense';
      const compBox = findCompositeControl(el);
      touchTargets.push({
        tag: el.tagName.toLowerCase(),
        selector: selectorHint(el),
        label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
        rect: toRect(el.getBoundingClientRect()),
        compositeRect: compBox ? toRect(compBox.getBoundingClientRect()) : null,
        isInlineParagraphLink: inPara,
        isLink: el.matches('a[href], [role="link"]'),
        inDenseList: inSemanticList || isCompact,
        isCompact,
        hasEquivalentTarget: el.hasAttribute('data-equivalent-target'),
        uaControlled: el.matches('input, select, textarea, summary'),
        isEssential: el.hasAttribute('data-essential-target'),
        isPrimaryAction: el.hasAttribute('data-primary-action') || el.matches('button[type="submit"]') || Boolean(el.closest('header')),
        hasVisibleBorder,
        isTab: el.getAttribute('role') === 'tab',
      });
    }

    // 4. 移动端首屏 Chrome 高度预算
    let firstContentTop = null;
    if (contentSel) {
      for (const el of document.querySelectorAll(contentSel)) {
        if (!isBoxRendered(el)) continue;
        const t = el.getBoundingClientRect().top;
        if (firstContentTop === null || t < firstContentTop) {
          firstContentTop = t;
        }
      }
    }

    // 5. 移动端折行孤悬行扫描
    const orphanRows = [];
    for (const wrap of document.querySelectorAll('header *, main *')) {
      if (wrap.closest('[role="dialog"], [role="tablist"], article, table')) continue;
      const ws = getComputedStyle(wrap);
      if (ws.display !== 'flex' || ws.flexWrap !== 'wrap') continue;
      if (!isBoxRendered(wrap)) continue;
      const wRect = wrap.getBoundingClientRect();
      if (wRect.width < vpWidth * 0.6) continue;
      const visibleChildren = Array.from(wrap.children).filter((c) => isBoxRendered(c));
      if (visibleChildren.length < 2) continue;

      const rows = [];
      for (const child of visibleChildren) {
        const cr = child.getBoundingClientRect();
        const existing = rows.find((r) => {
          const verticalOverlap = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top);
          const shorterHeight = Math.min(r.bottom - r.top, cr.height);
          return Math.abs(r.top - cr.top) <= 10 || verticalOverlap >= shorterHeight * 0.5;
        });
        if (existing) {
          existing.items.push(cr);
          existing.bottom = Math.max(existing.bottom, cr.bottom);
          existing.top = Math.min(existing.top, cr.top);
        } else {
          rows.push({ top: cr.top, bottom: cr.bottom, items: [cr] });
        }
      }
      if (rows.length >= 2) {
        for (let rIdx = 1; rIdx < rows.length; rIdx += 1) {
          const items = rows[rIdx].items;
          const minLeft = Math.min(...items.map((i) => i.left));
          const maxRight = Math.max(...items.map((i) => i.right));
          orphanRows.push({
            selector: selectorHint(wrap),
            containerWidth: Math.round(wRect.width * 10) / 10,
            usedSpan: Math.round((maxRight - minLeft) * 10) / 10,
            leftVoid: Math.round((minLeft - wRect.left) * 10) / 10,
            rightVoid: Math.round((wRect.right - maxRight) * 10) / 10,
            text: (wrap.textContent || '').trim().slice(0, 40),
          });
        }
      }
    }

    // 6. 排印与对比度采样
    const microFonts = [];
    const smallCjkPrimary = [];
    const nonTabularNumbers = [];
    const mobileWidows = [];
    const contrast = [];
    const cjkRegex = /[\u4e00-\u9fff]/;

    // 6a. 条目级中文主字阶检查：若卡片或列表项存在中文且其最大字号仍 < 14px，报主字阶扁平
    for (const art of Array.from(document.querySelectorAll('main article, main [role="listitem"]')).filter((a) => isBoxRendered(a)).slice(0, 20)) {
      let maxCjkFs = 0;
      let sampleText = '';
      for (const node of art.querySelectorAll('*')) {
        if (!isBoxRendered(node) || node.closest('svg, [aria-hidden="true"]')) continue;
        const t = directTextOf(node);
        if (t && cjkRegex.test(t)) {
          const fs = parseFloat(getComputedStyle(node).fontSize || '16');
          if (fs > maxCjkFs) {
            maxCjkFs = fs;
            sampleText = t.slice(0, 24);
          }
        }
      }
      if (maxCjkFs > 0 && maxCjkFs < 13.9 && smallCjkPrimary.length < 10) {
        smallCjkPrimary.push({ selector: selectorHint(art), fontSize: maxCjkFs, text: sampleText });
      }
    }
    for (const p of document.querySelectorAll('main p')) {
      if (!isBoxRendered(p) || p.closest('article, [role="alert"], [role="status"], svg, [aria-hidden="true"]')) continue;
      const t = directTextOf(p);
      const fs = parseFloat(getComputedStyle(p).fontSize || '16');
      if (t.length >= 15 && cjkRegex.test(t) && fs < 13.9 && smallCjkPrimary.length < 10) {
        smallCjkPrimary.push({ selector: selectorHint(p), fontSize: fs, text: t.slice(0, 24) });
      }
    }

    const isMetricToken = (txt) => {
      if (!txt || txt.length > 16) return false;
      if (/[a-z0-9-]+\.[a-z]{2,}/i.test(txt)) return false;
      if ((txt.match(/\d/g) || []).length < 2) return false;
      return /^[+\-$¥€£]?\d[\d,.\s:%/+-]*(?:[kKmMbB]|%|次|条|项|帖|个|人|天|小时|分钟)?$/.test(txt);
    };

    for (const el of document.querySelectorAll('main *')) {
      if (!isBoxRendered(el)) continue;
      if (el.closest('svg, [aria-hidden="true"]')) continue;
      const s = getComputedStyle(el);
      const fs = parseFloat(s.fontSize || '16');
      const directText = directTextOf(el);

      if (directText && fs < 11.9 && microFonts.length < 10) {
        microFonts.push({ selector: selectorHint(el), fontSize: fs, text: directText.slice(0, 24) });
      }

      if (
        isMetricToken(directText) &&
        !String(s.fontVariantNumeric || '').includes('tabular-nums') &&
        nonTabularNumbers.length < 10
      ) {
        nonTabularNumbers.push({ selector: selectorHint(el), text: directText });
      }

      if (directText && contrast.length < 80) {
        const fg = parseColor(s.color);
        const bg = effectiveBg(el);
        const ratio = fg ? contrastRatio(fg, bg) : null;
        const fw = parseFloat(s.fontWeight || '400');
        const isLargeText = fs >= 24 || (fs >= 18.66 && fw >= 700);
        if (ratio !== null) {
          contrast.push({
            kind: 'text',
            selector: selectorHint(el),
            text: directText.slice(0, 24),
            ratio,
            isLargeText,
          });
        }
      }

      if (el.matches('input[placeholder], textarea[placeholder]')) {
        const phColor = parseColor(getComputedStyle(el, '::placeholder').color);
        const bg = effectiveBg(el);
        const ratio = phColor ? contrastRatio(phColor, bg) : null;
        if (ratio !== null) {
          contrast.push({
            kind: 'placeholder',
            selector: selectorHint(el),
            text: el.getAttribute('placeholder') || '',
            ratio,
            isLargeText: false,
          });
        }
      }

      if (el.matches('input, select, textarea') && !findCompositeControl(el)) {
        const bw = parseFloat(s.borderTopWidth || '0');
        if (bw >= 1 && s.borderTopStyle !== 'none') {
          const bc = parseColor(s.borderTopColor);
          const ownBg = effectiveBg(el);
          const parentBg = effectiveBg(el.parentElement || document.body);
          if (bc && bc.a > 0.05) {
            contrast.push({
              kind: 'border',
              selector: selectorHint(el),
              label: selectorHint(el),
              ratio: contrastRatio(bc, parentBg),
              bgContrast: contrastRatio(ownBg, parentBg),
            });
          }
        }
      }

      if (vpWidth <= 768 && directText.length >= 8 && el.matches('p, div, span, [role="alert"], [role="status"], h1, h2')) {
        try {
          const textNode = Array.from(el.childNodes).find((n) => n.nodeType === 3 && (n.textContent || '').trim().length >= 8);
          if (textNode) {
            const range = document.createRange();
            range.selectNodeContents(textNode);
            const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5);
            const lineBoxes = [];
            for (const r of rects) {
              const last = lineBoxes[lineBoxes.length - 1];
              if (last && Math.abs(last.top - r.top) <= 4) {
                last.right = Math.max(last.right, r.right);
                last.left = Math.min(last.left, r.left);
              } else {
                lineBoxes.push({ top: r.top, left: r.left, right: r.right });
              }
            }
            if (lineBoxes.length >= 2) {
              const widestW = Math.max(...lineBoxes.map((line) => line.right - line.left));
              const lastW = lineBoxes[lineBoxes.length - 1].right - lineBoxes[lineBoxes.length - 1].left;
              if (widestW > 0 && lastW / widestW < 0.28 && mobileWidows.length < 8) {
                mobileWidows.push({
                  selector: selectorHint(el),
                  text: directText.slice(0, 40),
                  firstLineWidth: Math.round(widestW),
                  lastLineWidth: Math.round(lastW),
                });
              }
            }
          }
        } catch {
          // 忽略偶发 Range 测量异常
        }
      }
    }

    // 7. z-index 层级阶梯
    let maxStickyZ = 0;
    for (const el of document.querySelectorAll('*')) {
      if (!isBoxRendered(el)) continue;
      const s = getComputedStyle(el);
      if (s.position !== 'sticky' && s.position !== 'fixed') continue;
      if (
        el.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="alert"], [role="status"], [aria-live]') ||
        el.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        continue;
      }
      if (s.position === 'fixed') {
        const r = el.getBoundingClientRect();
        if (r.width >= vpWidth * 0.9 && r.height >= vpHeight * 0.9) continue;
      }
      const z = s.zIndex === 'auto' ? 0 : Number(s.zIndex) || 0;
      if (s.position === 'fixed' && z >= 100) continue;
      if (z < 1000 && z > maxStickyZ) maxStickyZ = z;
    }
    const dialogs = [];
    for (const dlg of document.querySelectorAll('[role="dialog"], [role="alertdialog"]')) {
      if (!isBoxRendered(dlg)) continue;
      dialogs.push({
        kind: 'dialog',
        selector: selectorHint(dlg),
        label: dlg.getAttribute('aria-label') || '',
        zIndex: getComputedStyle(dlg).zIndex,
      });
    }
    for (const menu of document.querySelectorAll('[role="menu"], [role="listbox"]')) {
      if (!isBoxRendered(menu) || menu.closest('[role="dialog"], [role="alertdialog"]')) continue;
      const ms = getComputedStyle(menu);
      if (ms.position !== 'fixed' && ms.position !== 'absolute') continue;
      dialogs.push({
        kind: 'menu',
        selector: selectorHint(menu),
        label: menu.getAttribute('aria-label') || '',
        zIndex: ms.zIndex,
      });
    }

    return {
      viewport: { width: vpWidth, height: vpHeight },
      overflow: {
        docEl: { scrollWidth: docEl.scrollWidth, clientWidth: docEl.clientWidth },
        main: main ? { scrollWidth: main.scrollWidth, clientWidth: main.clientWidth } : null,
        protrudingElements,
      },
      forms: { selects, rowControls },
      touchTargets,
      chromeBudget: { firstContentTop },
      orphanRows,
      typography: { microFonts, smallCjkPrimary, nonTabularNumbers, mobileWidows },
      contrast,
      layering: { maxStickyZ, dialogs },
    };
  }, contentSelector);
}

/** 尝试加载本地安装的 axe-core 并采集 WCAG AA 对比度与语义违规。 */
export async function tryRunAxe(page, { axePath: injectedAxePath = '' } = {}) {
  let axePath = '';
  if (injectedAxePath) {
    axePath = injectedAxePath;
  } else {
    try {
      const cwdRequire = createRequire(path.join(process.cwd(), 'package.json'));
      axePath = cwdRequire.resolve('axe-core/axe.min.js');
    } catch {
      return { available: false, reason: '未安装 axe-core', violations: [] };
    }
  }

  try {
    await page.addScriptTag({ path: axePath });
    const res = await page.evaluate(async () => {
      // @ts-ignore 运行时注入的全局 axe
      if (!window.axe) return { available: false, reason: '注入后 window.axe 不存在', violations: [] };
      // @ts-ignore
      const report = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
      });
      return { available: true, violations: report.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.length,
        target: v.nodes[0]?.target?.join(' ') || v.id,
      })) };
    });
    if (!res?.available) {
      return { available: false, reason: res?.reason || '注入后 axe-core 未返回可用报告', violations: [] };
    }
    return { available: true, reason: null, violations: res.violations };
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : String(err),
      violations: [],
    };
  }
}

/** 对单次浏览器视口组合执行访问、截图、快照采集与不变量分析。 */
async function auditViewport({ pw, engine, label, viewport, isMobile, opts, targetUrl, screenshotsDir }) {
  let browser;
  const executablePath = engine === 'chromium' ? opts.chromiumPath : opts.webkitPath;
  try {
    browser = await launchEngine(pw, engine, executablePath);
  } catch (err) {
    return {
      label,
      engine,
      viewport,
      skipped: true,
      reason: err instanceof Error ? err.message : String(err),
      findings: [],
      summary: { P0: 0, P1: 0, P2: 0, advisory: 0, total: 0 },
    };
  }

  try {
    const context = await browser.newContext({
      viewport,
      isMobile,
      hasTouch: isMobile,
      deviceScaleFactor: isMobile ? 2 : 1,
      extraHTTPHeaders: opts.headers,
    });
    if (opts.cookies.length > 0) {
      const domain = new URL(targetUrl).hostname;
      await context.addCookies(
        opts.cookies.map((c) => ({ name: c.name, value: c.value, domain, path: '/' }))
      );
    }
    const page = await context.newPage();
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
    if (opts.waitSelector) {
      await page.waitForSelector(opts.waitSelector, { timeout: 20000 });
    }
    if (opts.waitMs > 0) {
      await page.waitForTimeout(opts.waitMs);
    }

    const axeResult = await tryRunAxe(page);
    const snapshot = await collectPageSnapshot(page, opts.contentSelector);
    snapshot.axeViolations = axeResult.violations;
    snapshot.layout = await page.evaluate(collectLayoutMetrics, opts.contentSelector);
    if (!opts.contentSelector) {
      const inferredContentTop = inferFirstContentTop(snapshot.layout);
      if (inferredContentTop !== null) snapshot.chromeBudget.firstContentTop = inferredContentTop;
    }

    const screenshotName = `${label}.png`;
    const screenshotPath = path.join(screenshotsDir, screenshotName);
    await page.screenshot({ path: screenshotPath });

    const analysis = analyzeAuditSnapshot(snapshot);
    const layoutFindings = snapshot.layout ? analyzeLayoutMetrics(snapshot.layout) : [];
    const findings = [...analysis.findings, ...layoutFindings];
    const summary = {
      P0: findings.filter((finding) => finding.severity === 'P0').length,
      P1: findings.filter((finding) => finding.severity === 'P1').length,
      P2: findings.filter((finding) => finding.severity === 'P2').length,
      advisory: findings.filter((finding) => finding.severity === 'advisory').length,
      total: findings.length,
    };
    await context.close();

    return {
      label,
      engine,
      viewport,
      skipped: false,
      screenshot: path.join('screenshots', screenshotName),
      axeAvailable: axeResult.available,
      axeReason: axeResult.reason || null,
      chromeBudget: snapshot.chromeBudget,
      layout: snapshot.layout,
      findings,
      summary,
    };
  } finally {
    await browser.close();
  }
}

/** 命令行主入口。 */
async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(formatUsage());
    return;
  }
  if (!opts.url) {
    console.error('错误：必须通过 --url <地址> 指定目标页面。\n');
    console.error(formatUsage());
    process.exit(1);
  }

  const desktopVp = parseViewport(opts.desktop);
  const mobileVp = parseViewport(opts.mobile);
  const outDir = path.resolve(opts.out);
  const screenshotsDir = path.join(outDir, 'screenshots');
  fs.mkdirSync(screenshotsDir, { recursive: true });

  let pw = null;
  let pwError = '';
  try {
    pw = resolvePlaywrightModule(opts.playwrightPath);
  } catch (err) {
    pwError = err instanceof Error ? err.message : String(err);
  }

  const runs = [];
  const makeSkippedRun = (label, engine, viewport, reason) => ({
    label,
    engine,
    viewport,
    skipped: true,
    reason,
    findings: [],
    summary: { P0: 0, P1: 0, P2: 0, advisory: 0, total: 0 },
  });

  if (!pw) {
    runs.push(makeSkippedRun('desktop-chromium', 'chromium', desktopVp, pwError));
    runs.push(makeSkippedRun('mobile-chromium', 'chromium', mobileVp, pwError));
    runs.push(
      makeSkippedRun(
        'mobile-webkit',
        'webkit',
        mobileVp,
        opts.skipWebkit ? '用户传入 --skip-webkit' : pwError
      )
    );
  } else {
    runs.push(
      await auditViewport({
        pw,
        engine: 'chromium',
        label: 'desktop-chromium',
        viewport: desktopVp,
        isMobile: false,
        opts,
        targetUrl: opts.url,
        screenshotsDir,
      })
    );

    runs.push(
      await auditViewport({
        pw,
        engine: 'chromium',
        label: 'mobile-chromium',
        viewport: mobileVp,
        isMobile: true,
        opts,
        targetUrl: opts.url,
        screenshotsDir,
      })
    );

    if (!opts.skipWebkit) {
      runs.push(
        await auditViewport({
          pw,
          engine: 'webkit',
          label: 'mobile-webkit',
          viewport: mobileVp,
          isMobile: true,
          opts,
          targetUrl: opts.url,
          screenshotsDir,
        })
      );
    } else {
      runs.push(makeSkippedRun('mobile-webkit', 'webkit', mobileVp, '用户传入 --skip-webkit'));
    }
  }

  const totals = runs.reduce(
    (acc, run) => {
      acc.P0 += run.summary?.P0 ?? 0;
      acc.P1 += run.summary?.P1 ?? 0;
      acc.P2 += run.summary?.P2 ?? 0;
      acc.advisory += run.summary?.advisory ?? 0;
      acc.total += run.summary?.total ?? 0;
      return acc;
    },
    { P0: 0, P1: 0, P2: 0, advisory: 0, total: 0 }
  );

  const skippedRuns = runs.filter((run) => run.skipped);
  const degraded = skippedRuns.length > 0;
  const degradedReason =
    pwError ||
    (skippedRuns.length > 0
      ? skippedRuns.map((run) => `${run.label}: ${run.reason}`).join('; ')
      : null);

  const report = {
    meta: {
      url: opts.url,
      generatedAt: new Date().toISOString(),
      desktop: desktopVp,
      mobile: mobileVp,
      degraded,
      ...(degradedReason ? { degradedReason } : {}),
    },
    degraded,
    ...(degradedReason ? { degradedReason } : {}),
    totals,
    runs,
  };

  const outJson = path.join(outDir, '01-audit-metrics.json');
  fs.writeFileSync(outJson, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ outJson, totals, runCount: runs.length, degraded }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
