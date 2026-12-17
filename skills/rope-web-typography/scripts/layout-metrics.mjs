/**
 * Browser-side content geometry and a conservative rhythm heuristic.
 * `collectLayoutMetrics` is intentionally closure-free so callers can pass it
 * directly to Playwright's page.evaluate(fn, selector).
 */
export function collectLayoutMetrics(contentSelector = '') {
  const hash = (value) => {
    let h = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      h ^= value.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  };
  const normalize = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
  const visible = (el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const closedDetails = el.closest('details:not([open])');
    if (closedDetails && el !== closedDetails && !el.closest('summary')) return false;
    let ancestor = el;
    while (ancestor && ancestor.nodeType === 1) {
      if (ancestor.hasAttribute('hidden')) return false;
      const style = getComputedStyle(ancestor);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0) return false;
      ancestor = ancestor.parentElement;
    }
    return true;
  };
  const visibleBounds = (el) => {
    const bounds = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    let ancestor = el.parentElement;
    while (ancestor && ancestor.nodeType === 1) {
      const style = getComputedStyle(ancestor);
      const rect = ancestor.getBoundingClientRect();
      const clipsX = ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX);
      const clipsY = ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowY);
      if (clipsX) {
        const borderLeft = Number.parseFloat(style.borderLeftWidth) || 0;
        const borderRight = Number.parseFloat(style.borderRightWidth) || 0;
        const scrollbarWidth = Math.max(0, ancestor.offsetWidth - ancestor.clientWidth - Math.round(borderLeft) - Math.round(borderRight));
        const scrollbarLeft = Math.max(0, ancestor.clientLeft - Math.round(borderLeft));
        const scrollbarRight = Math.max(0, scrollbarWidth - scrollbarLeft);
        const left = rect.left + borderLeft + scrollbarLeft;
        bounds.left = Math.max(bounds.left, left);
        bounds.right = Math.min(bounds.right, rect.right - borderRight - scrollbarRight);
      }
      if (clipsY) {
        const borderTop = Number.parseFloat(style.borderTopWidth) || 0;
        const borderBottom = Number.parseFloat(style.borderBottomWidth) || 0;
        const scrollbarHeight = Math.max(0, ancestor.offsetHeight - ancestor.clientHeight - Math.round(borderTop) - Math.round(borderBottom));
        const scrollbarTop = Math.max(0, ancestor.clientTop - Math.round(borderTop));
        const scrollbarBottom = Math.max(0, scrollbarHeight - scrollbarTop);
        const top = rect.top + borderTop + scrollbarTop;
        bounds.top = Math.max(bounds.top, top);
        bounds.bottom = Math.min(bounds.bottom, rect.bottom - borderBottom - scrollbarBottom);
      }
      ancestor = ancestor.parentElement;
    }
    return bounds;
  };
  const cssPath = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 5) {
      let part = node.tagName.toLowerCase();
      if (node.id) { parts.unshift(`${part}#${CSS.escape(node.id)}`); break; }
      const classes = Array.from(node.classList || []).slice(0, 2);
      if (classes.length) part += `.${classes.map((name) => CSS.escape(name)).join('.')}`;
      if (node.parentElement) {
        const peers = Array.from(node.parentElement.children).filter((peer) => peer.tagName === node.tagName);
        if (peers.length > 1) part += `:nth-of-type(${peers.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(' > ');
  };
  const semanticChildren = (root) => {
    const selectors = ['[data-layout-item]', '[role="listitem"]', 'li', 'tbody tr', 'article', '.card'];
    for (const selector of selectors) {
      const matches = Array.from(root.querySelectorAll(selector)).filter((el) => !el.parentElement?.closest(selector));
      if (matches.length >= 2) return matches;
    }
    const direct = Array.from(root.children).filter((el) => !el.matches('a,button,input,select,textarea,summary,[role="button"],[role="link"]'));
    if (direct.length >= 2) {
      const groups = new Map();
      for (const el of direct) groups.set(`${el.tagName}.${Array.from(el.classList).sort().join('.')}`, (groups.get(`${el.tagName}.${Array.from(el.classList).sort().join('.')}`) || 0) + 1);
      const common = [...groups].sort((a, b) => b[1] - a[1])[0];
      if (common?.[1] >= 2) return direct.filter((el) => `${el.tagName}.${Array.from(el.classList).sort().join('.')}` === common[0]);
    }
    return [root];
  };
  const main = document.querySelector('main,[role="main"]') || document.body;
  let roots = [];
  let selectorError = null;
  if (contentSelector) {
    try { roots = Array.from(document.querySelectorAll(contentSelector)); }
    catch (error) { selectorError = String(error?.message || error); }
  } else {
    for (const selector of ['main [data-layout-item]', 'main [role="listitem"]', 'main tbody tr', 'main article', 'main section > ul > li', 'main form', 'main table', 'main']) {
      const matches = Array.from(document.querySelectorAll(selector));
      if (matches.length) { roots = matches; break; }
    }
  }
  if (roots.length === 1) {
    const selected = roots[0];
    const isItem = selected.matches('article,li,tr,form,[role="listitem"],[data-layout-item]');
    if (!isItem) roots = semanticChildren(selected);
  }
  if (!roots.length && !selectorError && !contentSelector) roots = semanticChildren(main);
  roots = roots.filter((el) => el && el.nodeType === 1 && visible(el) && (
    (el.innerText || '').trim().length > 0 || el.matches('input,select,textarea,canvas,svg,img,video') ||
    el.querySelector('input,select,textarea,canvas,svg,img,video,[role="img"]')
  ));

  const lineGeometry = (el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const lines = [];
    let text = '';
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      let ancestor = node.parentElement;
      let rendered = true;
      let closedDetailsBody = false;
      while (ancestor && el.contains(ancestor)) {
        if (ancestor.hasAttribute('hidden')) { rendered = false; break; }
        const style = getComputedStyle(ancestor);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0) { rendered = false; break; }
        if (ancestor.matches('details:not([open])') && !node.parentElement.closest('summary')) closedDetailsBody = true;
        if (ancestor === el) break;
        ancestor = ancestor.parentElement;
      }
      if (!rendered || closedDetailsBody) continue;
      text += ` ${node.nodeValue}`;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width <= 0 || rect.height <= 0) continue;
        const top = Math.round(rect.top * 10) / 10;
        let line = lines.find((candidate) => candidate.top < rect.bottom && candidate.bottom > rect.top);
        if (!line) { line = { top, bottom: rect.bottom, left: rect.left, right: rect.right }; lines.push(line); }
        line.bottom = Math.max(line.bottom, rect.bottom);
        line.left = Math.min(line.left, rect.left);
        line.right = Math.max(line.right, rect.right);
      }
    }
    lines.sort((a, b) => a.top - b.top);
    const tops = lines.map((line) => Math.round(line.top * 10) / 10);
    const heights = lines.map((line) => Math.round((line.bottom - line.top) * 10) / 10);
    const gaps = lines.slice(1).map((line, index) => Math.round((line.top - lines[index].bottom) * 10) / 10);
    return { text: text.replace(/\s+/g, ' ').trim(), lines, tops, heights, gaps };
  };
  const items = roots.map((el, index) => {
    const rect = el.getBoundingClientRect();
    const bounds = visibleBounds(el);
    const geometry = lineGeometry(el);
    const textTop = geometry.lines.length ? geometry.lines[0].top : rect.top;
    const textBottom = geometry.lines.length ? geometry.lines[geometry.lines.length - 1].bottom : rect.top;
    const hrefs = Array.from(el.querySelectorAll('a[href]')).map((a) => a.getAttribute('href') || '').sort();
    const contentClone = el.cloneNode(true);
    for (const node of Array.from(contentClone.querySelectorAll('a,button,input,select,textarea,summary,[role="button"],[role="link"],[hidden],[aria-hidden="true"],[role="region"],[data-expanded-content]'))) node.remove();
    const bodyWalker = document.createTreeWalker(contentClone, NodeFilter.SHOW_TEXT);
    const bodyParts = [];
    while (bodyWalker.nextNode()) {
      const part = normalize(bodyWalker.currentNode.nodeValue);
      if (part) bodyParts.push(part);
    }
    // Sort text leaves so moving a details row in the card does not change its identity.
    const bodyFingerprint = bodyParts.sort().join('|');
    const actionFingerprint = Array.from(el.querySelectorAll('a,button,input,select,textarea,summary,[role="button"],[role="link"]'))
      .map((action) => `${normalize(action.textContent || action.getAttribute('aria-label'))}:${action.getAttribute('href') || ''}`).sort().join('|');
    const keySource = `${bodyFingerprint}\n${actionFingerprint}\n${hrefs.join('\n')}`;
    const actions = Array.from(el.querySelectorAll('a,button,input,select,textarea,summary,[role="button"],[role="link"]')).filter(visible);
    const interactionTargets = actions.map((action) => {
      const actionRect = action.getBoundingClientRect();
      const actionText = lineGeometry(action);
      const actionTextHeight = actionText.lines.length ? actionText.lines[actionText.lines.length - 1].bottom - actionText.lines[0].top : 0;
      const staticValue = action.matches('input[type="button"],input[type="submit"],input[type="reset"]') ? action.getAttribute('value') : '';
      const actionName = normalize(action.getAttribute('aria-label') || action.getAttribute('title') || action.innerText || action.textContent || staticValue || '');
      const actionHref = (action.getAttribute('href') || '').trim();
      const actionKind = `${action.tagName.toLowerCase()}:${action.getAttribute('role') || ''}:${action.getAttribute('type') || ''}`;
      return {
        ...(actionName || actionHref ? { actionKey: hash(`${actionKind}|${actionName}|${actionHref}`) } : {}),
        target: cssPath(action),
        height: Math.round(actionRect.height * 10) / 10,
        top: Math.round((actionRect.top + scrollY) * 10) / 10,
        bottom: Math.round((actionRect.bottom + scrollY) * 10) / 10,
        left: Math.round(actionRect.left * 10) / 10,
        right: Math.round(actionRect.right * 10) / 10,
        width: Math.round(actionRect.width * 10) / 10,
        textHeight: Math.round(actionTextHeight * 10) / 10,
        extraHeight: Math.round(Math.max(0, actionRect.height - actionTextHeight) * 10) / 10,
      };
    });
    const hitAreaHeight = interactionTargets.reduce((max, action) => Math.max(max, action.height), 0);
    const previousGeometry = index ? lineGeometry(roots[index - 1]) : null;
    const previousTextBottom = previousGeometry?.lines.length ? previousGeometry.lines[previousGeometry.lines.length - 1].bottom : null;
    return {
      key: hash(keySource),
      target: cssPath(el),
      top: Math.round((rect.top + scrollY) * 10) / 10,
      height: Math.round(rect.height * 10) / 10,
      width: Math.round(rect.width * 10) / 10,
      textTop: Math.round((textTop + scrollY) * 10) / 10,
      textBottom: Math.round((textBottom + scrollY) * 10) / 10,
      textHeight: Math.round((textBottom - textTop) * 10) / 10,
      textLineTops: geometry.tops.map((value) => Math.round((value + scrollY) * 10) / 10),
      textLineHeights: geometry.heights,
      textGaps: geometry.gaps,
      precedingGap: previousTextBottom !== null ? Math.round((textTop - previousTextBottom) * 10) / 10 : null,
      hitAreaHeight: Math.round(hitAreaHeight * 10) / 10,
      extraHitAreaHeight: Math.round(Math.max(0, ...interactionTargets.map((action) => action.extraHeight)) * 10) / 10,
      interactionTargets,
      visible: visible(el) && rect.width > 0 && rect.height > 0 && Math.min(rect.right, bounds.right) > Math.max(rect.left, bounds.left) && Math.min(rect.bottom, bounds.bottom) > Math.max(rect.top, bounds.top),
      complete: visible(el) && rect.width > 0 && rect.height > 0 && rect.left >= bounds.left && rect.right <= bounds.right && rect.top >= bounds.top && rect.bottom <= bounds.bottom && (geometry.text.length > 0 || actions.length > 0 || Boolean(el.querySelector('canvas,svg,img,video,[role="img"]'))),
    };
  });
  const sortKeys = items.map((entry) => entry.key).sort();
  const stateParts = [];
  const identity = (el) => hash(`${normalize(el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.textContent)}|${el.getAttribute('href') || ''}|${el.getAttribute('name') || ''}`);
  for (const el of Array.from(document.querySelectorAll('input,select,textarea,[aria-expanded],[aria-pressed],[aria-selected],details[open]'))) {
    const tag = el.tagName.toLowerCase();
    if (el.matches('[aria-expanded],[aria-pressed],[aria-selected]')) {
      for (const name of ['aria-expanded', 'aria-pressed', 'aria-selected']) if (el.hasAttribute(name)) stateParts.push(`${name}:${identity(el)}:${el.getAttribute(name)}`);
    }
      if (el.matches('details[open]')) stateParts.push(`details:${identity(el)}:open`);
    if (el.matches('input,select,textarea')) {
      if (el.type === 'password' || el.type === 'hidden') continue;
      if (el.type === 'checkbox' || el.type === 'radio') stateParts.push(`${tag}:${identity(el)}:${el.type}:${el.name || ''}:${el.checked ? 1 : 0}:${hash(el.value || '')}`);
      else if (el.matches('select')) stateParts.push(`select:${identity(el)}:${el.name || ''}:${hash(el.value)}`);
      else if (el.value && (el.type === 'search' || /filter|search|query/i.test(`${el.name} ${el.placeholder} ${el.getAttribute('aria-label')}`))) stateParts.push(`input:${identity(el)}:${el.name || ''}:${hash(el.value)}`);
    }
  }
  const visibleCount = items.filter((entry) => entry.visible).length;
  const completeCount = items.filter((entry) => entry.complete).length;
  const kindNode = roots[0] || main;
  const contentKind = kindNode.closest('dialog,[role="dialog"]') ? 'dialog'
    : kindNode.closest('table') ? 'table'
      : kindNode.closest('form') ? 'form'
        : kindNode.closest('article') ? 'article'
          : kindNode.closest('[class*="dashboard"],[data-dashboard]') ? 'dashboard'
            : roots.length > 1 ? 'repeated-content' : 'content';
  return {
    schemaVersion: 'layout-metrics-v2',
    contentSelector: contentSelector || null,
    selectorError,
    contentKind,
    totalItems: items.length,
    visibleItems: visibleCount,
    completeItems: completeCount,
    dataKey: hash(sortKeys.join('|')),
    stateKey: hash(stateParts.sort().join('|')),
    items,
    viewport: { width: innerWidth, height: innerHeight, scrollY: Math.round(scrollY * 10) / 10 },
  };
}

const median = (values) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Return explainable, advisory-only clues; callers can combine these with visual review. */
export function analyzeLayoutMetrics(layout) {
  if (!layout || !Array.isArray(layout.items) || layout.items.length === 0) return [];
  const lineGaps = layout.items.flatMap((entry) => entry.textGaps || []);
  const lineHeights = layout.items.flatMap((entry) => entry.textLineHeights || []);
  const linePitches = layout.items.flatMap((entry) => (entry.textLineHeights || []).map((height, index) =>
    height + Math.max(0, entry.textGaps?.[index] || 0)
  ));
  const groupGaps = layout.items.slice(1).map((entry) => entry.precedingGap).filter((value) => Number.isFinite(value) && value >= 0);
  const typicalLineGap = median(lineGaps);
  const typicalLineHeight = median(lineHeights);
  const typicalLinePitch = median(linePitches);
  const typicalGroupGap = median(groupGaps);
  const findings = [];
  const hasOverlappingTextBlocks = layout.items.slice(1).some((entry) => Number.isFinite(entry.precedingGap) && entry.precedingGap < 0);
  if (layout.items.length > 1 && !hasOverlappingTextBlocks && typicalGroupGap !== null && typicalLinePitch !== null &&
    typicalGroupGap >= typicalLinePitch * 2 && typicalGroupGap > (typicalLineGap ?? 0) + typicalLinePitch) {
    const targetItem = layout.items.find((entry) => Number.isFinite(entry.precedingGap) && entry.precedingGap >= typicalGroupGap) || layout.items[1];
    findings.push({
      invariant: 'content-layout-rhythm',
      severity: 'advisory',
      ruleType: 'heuristic',
      target: targetItem.target || targetItem.key || layout.contentSelector || 'content',
      message: `相邻条目的文字末到文字首实测间隔中位数 ${Math.round(typicalGroupGap)}px，条目内文字行距（行高加行间实测间隙）中位数 ${Math.round(typicalLinePitch)}px；组间距离约为行距的 ${Math.round((typicalGroupGap / typicalLinePitch) * 10) / 10} 倍。请结合视觉分组判断。`,
      detail: { typicalGroupGap: Math.round(typicalGroupGap * 10) / 10, typicalLineGap: typicalLineGap === null ? null : Math.round(typicalLineGap * 10) / 10, typicalLinePitch: Math.round(typicalLinePitch * 10) / 10 },
    });
  }
  if (layout.items.length > 1 && !hasOverlappingTextBlocks && typicalLineGap !== null && typicalGroupGap !== null &&
    typicalLineGap >= Math.max((typicalLineHeight || 0) * 2, typicalGroupGap * 2, 12)) {
    const targetItem = layout.items.find((entry) => (entry.textGaps || []).some((gap) => gap >= typicalLineGap)) || layout.items[0];
    findings.push({
      invariant: 'content-affinity-rhythm',
      severity: 'advisory',
      ruleType: 'heuristic',
      target: targetItem.target || targetItem.key || layout.contentSelector || 'content',
      message: `条目内文字的实测行间留白中位数 ${Math.round(typicalLineGap)}px（行高 ${Math.round(typicalLineHeight || 0)}px），条目间文字留白中位数 ${Math.round(typicalGroupGap)}px；组内留白明显大于组间，可能弱化内容亲密性，请结合排版意图判断。`,
      detail: { typicalGroupGap: Math.round(typicalGroupGap * 10) / 10, typicalLineGap: Math.round(typicalLineGap * 10) / 10, typicalLineHeight: typicalLineHeight === null ? null : Math.round(typicalLineHeight * 10) / 10 },
    });
  }
  const oversized = (action) => action.textHeight > 0 && action.height >= 40 && action.extraHeight >= 18 && action.height >= action.textHeight * 1.7;
  const expanded = layout.items.flatMap((entry) => (entry.interactionTargets || [])
    .filter(oversized)
    .map((action) => ({ ...action, item: entry })));
  const multiActionItems = layout.items.filter((entry) => {
    const largeActions = (entry.interactionTargets || []).filter(oversized);
    return largeActions.some((action, index) => largeActions.slice(index + 1).some((next) =>
      Math.abs((action.top ?? 0) - (next.top ?? 0)) >= Math.min(action.height, next.height) * 0.5
    ));
  });
  if (expanded.length >= Math.max(3, Math.ceil(layout.items.length * 0.6)) || multiActionItems.length > 0) {
    const sample = multiActionItems.length ? multiActionItems[0].interactionTargets.find(oversized) : expanded[0];
    const sampleItem = multiActionItems.length ? multiActionItems[0] : sample.item;
    findings.push({
      invariant: 'content-hit-area-proportion',
      severity: 'advisory',
      ruleType: 'heuristic',
      target: sample.target || sampleItem.target || sampleItem.key || layout.contentSelector || 'content',
      message: `交互目标的触控区域相对其自身文字较高：代表目标 ${Math.round(sample.height)}px，文字 ${Math.round(sample.textHeight)}px，额外纵向空间 ${Math.round(sample.extraHeight)}px；该空间可能用于触控，请结合相邻文字节奏判断。`,
      detail: { hitAreaHeight: sample.height, textHeight: sample.textHeight, extraHeight: sample.extraHeight, occurrences: expanded.length, multiActionItemCount: multiActionItems.length },
    });
  }
  return findings;
}
