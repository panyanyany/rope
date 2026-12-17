import { useEffect, useMemo, useRef, useState } from 'react';

/** 历史日报期次示例数据。 */
const DATE_OPTIONS = [
  {
    value: '2026-12-17',
    label: '2026-12-17（新词 73 · X 需求 2 · 06:11）',
  },
  {
    value: '2026-12-16',
    label: '2026-12-16（新词 64 · X 需求 3 · 06:10）',
  },
  {
    value: '2026-12-15',
    label: '2026-12-15（新词 58 · X 需求 1 · 06:09）',
  },
];

/** 顶层来源与工具栏页签定义。 */
const RADAR_TABS = [
  { id: 'source-google', title: '谷歌词根', badge: '+73', badgeTone: 'new' },
  { id: 'source-tiktok-roots', title: 'TikTok 词根', badge: '+12', badgeTone: 'new' },
  { id: 'source-ai-sites', title: 'AI 站', badge: '+4', badgeTone: 'new' },
  { id: 'x-needs', title: 'X 需求', badge: '+2', badgeTone: 'new' },
  { id: 'x-discoveries', title: 'X 链接发现', badge: '+662', badgeTone: 'new' },
  { id: 'costs', title: '费用', count: '855', errorText: '异常 109' },
];

/** 颜色图例说明项。 */
const LEGEND_ITEMS = [
  { label: '新词（红）', dotClass: 'dot-red' },
  { label: '旧词（蓝）', dotClass: 'dot-blue' },
  { label: '未记录或待定（黑）', dotClass: 'dot-ink' },
  { label: '重复或已拦截（灰）', dotClass: 'dot-muted' },
];

/** X 链接发现聚合样本条目。 */
const DISCOVERY_ITEMS = [
  {
    id: 'disc-1',
    range: 'today',
    category: '游戏',
    likes: 42139,
    summary: '洗头遇鬼恐怖游戏',
    postUrl: 'https://x.com/i/web/status/1869100001',
    links: [
      {
        label: 'shampoo-no-kehai.pages.dev',
        href: 'https://shampoo-no-kehai.pages.dev/',
        short: false,
      },
      {
        label: '未展开短链',
        href: 'https://t.co/shampoo991',
        short: true,
      },
    ],
    extraPosts: [],
  },
  {
    id: 'disc-2',
    range: 'today',
    category: '测验',
    likes: 25299,
    summary: '根据喜好猜偶像测验',
    postUrl: 'https://x.com/i/web/status/1869100002',
    links: [
      {
        label: 'oshiate.sugitya.com',
        href: 'https://oshiate.sugitya.com/',
        short: false,
      },
      {
        label: '未展开短链',
        href: 'https://t.co/oshiate22',
        short: true,
      },
    ],
    extraPosts: [
      {
        id: 'disc-2-a',
        likes: 1840,
        postUrl: 'https://x.com/i/web/status/1869100201',
        domain: 'oshiate.sugitya.com',
      },
      {
        id: 'disc-2-b',
        likes: 912,
        postUrl: 'https://x.com/i/web/status/1869100202',
        domain: 't.co/oshiate22',
      },
    ],
  },
  {
    id: 'disc-3',
    range: 'today',
    category: '测验',
    likes: 21976,
    summary: '答题猜高中测验',
    postUrl: 'https://x.com/i/web/status/1869100003',
    links: [
      {
        label: 'highschool-quiz.example.com',
        href: 'https://highschool-quiz.example.com/',
        short: false,
      },
    ],
    extraPosts: [],
  },
  {
    id: 'disc-4',
    range: 'today',
    category: '工具',
    likes: 18420,
    summary: '像素风精灵图生成器',
    postUrl: 'https://x.com/i/web/status/1869100004',
    links: [
      {
        label: 'github.com/indie-author/very-long-pixel-sprite-generator-toolkit/blob/main/README.md',
        href: 'https://github.com/indie-author/very-long-pixel-sprite-generator-toolkit/blob/main/README.md',
        short: false,
      },
    ],
    extraPosts: [],
  },
  {
    id: 'disc-5',
    range: 'history',
    category: '工具',
    likes: 15210,
    summary: '在线批量抠图与白底去背工具',
    postUrl: 'https://x.com/i/web/status/1868800005',
    links: [
      {
        label: 'bg-cutout.example.app',
        href: 'https://bg-cutout.example.app/',
        short: false,
      },
    ],
    extraPosts: [],
  },
];

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="4" y1="6" x2="20" y2="6" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="18" x2="20" y2="18" />
    </svg>
  );
}

function ChevronLeftIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function ExternalLinkIcon({ size = 12 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

export default function App() {
  const [dateIndex, setDateIndex] = useState(0);
  const [activeTab, setActiveTab] = useState('x-discoveries');
  const [range, setRange] = useState('today');
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [openPopover, setOpenPopover] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const tablistRef = useRef(null);
  const activeTabRef = useRef(null);
  const popoverRootRef = useRef(null);

  // 初始化时让当前选中 Tab 居中进入横滑视口。
  useEffect(() => {
    const tabEl = activeTabRef.current;
    if (tabEl && typeof tabEl.scrollIntoView === 'function') {
      tabEl.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
    }
  }, [activeTab]);

  // 点击外部或按 Escape 关闭顶部弹窗。
  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (event) => {
      if (popoverRootRef.current && !popoverRootRef.current.contains(event.target)) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openPopover]);

  const currentDate = DATE_OPTIONS[dateIndex];
  const hasPrevDate = dateIndex < DATE_OPTIONS.length - 1;
  const hasNextDate = dateIndex > 0;

  const filteredItems = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return DISCOVERY_ITEMS.filter((item) => {
      if (range === 'today' && item.range !== 'today') return false;
      if (category && item.category !== category) return false;
      if (!keyword) return true;
      const linkText = item.links.map((link) => `${link.label} ${link.href}`).join(' ').toLowerCase();
      return (
        item.summary.toLowerCase().includes(keyword) ||
        item.postUrl.toLowerCase().includes(keyword) ||
        linkText.includes(keyword)
      );
    });
  }, [range, category, query]);

  const isFiltered = Boolean(category || query.trim() || range === 'history');
  const matchedSummary = isFiltered
    ? `状态：采集完成 · 匹配 ${filteredItems.length} / 662 帖 · 合并后 ${filteredItems.length} 项`
    : '状态：采集完成 · 匹配 662 / 662 帖 · 合并后 614 项';

  return (
    <div className="app-shell">
      <aside className="desktop-sidebar" aria-label="后台主导航">
        <div className="sidebar-brand">
          <div className="sidebar-title">新词雷达后台</div>
          <div className="sidebar-sub">信号发现 · 方向台账 · 研究知识库</div>
        </div>
        <nav className="sidebar-nav">
          <div className="sidebar-group-label">信号发现</div>
          <a href="#x-discoveries" className="sidebar-link active">
            新词日报
          </a>
          <a href="#daily" className="sidebar-link">
            处理详情
          </a>
          <a href="#emd" className="sidebar-link">
            EMD 词库
          </a>
          <div className="sidebar-group-label">方向研究</div>
          <a href="#directions" className="sidebar-link">
            方向探索台账
          </a>
          <a href="#domains" className="sidebar-link">
            域名档案
          </a>
          <a href="#research" className="sidebar-link">
            研究知识库
          </a>
        </nav>
      </aside>

      <div className="app-content-column">
        <header className="mobile-header">
          <button
            type="button"
            className="menu-trigger"
            aria-label="打开导航菜单"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((prev) => !prev)}
          >
            <MenuIcon />
          </button>
          <span className="mobile-header-title">新词日报</span>
          <span className="mobile-header-spacer" aria-hidden="true" />
        </header>

        {drawerOpen ? (
          <div className="mobile-drawer" role="dialog" aria-label="后台导航菜单">
            <div className="mobile-drawer-card">
              <div className="mobile-drawer-head">
                <strong>新词雷达后台</strong>
                <button type="button" onClick={() => setDrawerOpen(false)} aria-label="关闭菜单">
                  ✕
                </button>
              </div>
              <a href="#x-discoveries" onClick={() => setDrawerOpen(false)}>
                新词日报
              </a>
              <a href="#daily" onClick={() => setDrawerOpen(false)}>
                处理详情
              </a>
              <a href="#directions" onClick={() => setDrawerOpen(false)}>
                方向探索台账
              </a>
            </div>
          </div>
        ) : null}

        <main className="main-canvas">
          <div className="radar-stack">
            <div className="radar-toolbar">
              <div className="toolbar-left">
                <h1 className="desktop-only-title">新词日报</h1>
                <div className="date-picker" data-radar-date-picker="true">
                  <button
                    type="button"
                    aria-label="上一天"
                    title="上一天"
                    className="date-nav-btn"
                    disabled={!hasPrevDate}
                    onClick={() => hasPrevDate && setDateIndex((i) => i + 1)}
                  >
                    <ChevronLeftIcon />
                  </button>

                  <div className="date-select-wrap">
                    <span className="date-calendar-icon">
                      <CalendarIcon />
                    </span>
                    <select
                      aria-label="选择日报日期"
                      className="date-select"
                      value={currentDate.value}
                      onChange={(event) => {
                        const nextIdx = DATE_OPTIONS.findIndex(
                          (option) => option.value === event.target.value
                        );
                        if (nextIdx >= 0) setDateIndex(nextIdx);
                      }}
                    >
                      {DATE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <span className="date-chevron-icon">
                      <ChevronDownIcon />
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-label="下一天"
                    title="下一天"
                    className="date-nav-btn"
                    disabled={!hasNextDate}
                    onClick={() => hasNextDate && setDateIndex((i) => i - 1)}
                  >
                    <ChevronRightIcon />
                  </button>
                </div>
              </div>

              <div className="toolbar-utilities" ref={popoverRootRef}>
                <button
                  type="button"
                  className="btn-paused-utility"
                  aria-label="暂停 2 项"
                  aria-expanded={openPopover === 'paused'}
                  onClick={() => setOpenPopover((prev) => (prev === 'paused' ? null : 'paused'))}
                >
                  <span aria-hidden="true">⚠</span>
                  <span>2</span>
                </button>

                <button
                  type="button"
                  className="btn-legend-utility"
                  aria-expanded={openPopover === 'legend'}
                  onClick={() => setOpenPopover((prev) => (prev === 'legend' ? null : 'legend'))}
                >
                  图例
                </button>

                <a href="#daily-detail" className="detail-text-link">
                  详情 →
                </a>

                {openPopover === 'paused' ? (
                  <div className="toolbar-popover" role="dialog" aria-label="暂停路线提示">
                    <p>当前已暂停路线：TikTok 热词、AI 站监控</p>
                    <p className="popover-meta">生成时间：2026-12-17 14:11（北京时间）</p>
                  </div>
                ) : null}

                {openPopover === 'legend' ? (
                  <div className="toolbar-popover toolbar-popover-legend" role="dialog" aria-label="颜色图例与生成时间">
                    <div className="legend-list">
                      {LEGEND_ITEMS.map((item) => (
                        <div key={item.label} className="legend-item">
                          <span className={`legend-dot ${item.dotClass}`} />
                          <span>{item.label}</span>
                        </div>
                      ))}
                    </div>
                    <p className="popover-meta">生成时间：2026-12-17 14:11（北京时间）</p>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="collection-notice">
              上涨词采集未完整: 完成 431, 待取回 0, 失败 109, 状态未知 0。当前仅展示已取得的结果。
            </div>

            <div className="tablist-wrap">
              <div
                ref={tablistRef}
                role="tablist"
                aria-label="新词日报来源切换"
                className="radar-tablist"
              >
                {RADAR_TABS.map((tab) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={selected ? activeTabRef : undefined}
                      id={`radar-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={`radar-panel-${tab.id}`}
                      onClick={() => setActiveTab(tab.id)}
                      className={selected ? 'radar-tab is-active' : 'radar-tab'}
                    >
                      <span>{tab.title}</span>
                      {tab.count ? <span className="tab-count-pill">{tab.count}</span> : null}
                      {tab.errorText ? <span className="tab-error-pill">{tab.errorText}</span> : null}
                      {tab.badge ? (
                        <span className={selected ? 'tab-new-pill is-active' : 'tab-new-pill'}>
                          {tab.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <section
              id={`radar-panel-${activeTab}`}
              role="tabpanel"
              aria-labelledby={`radar-tab-${activeTab}`}
              className="radar-tabpanel"
            >
              {activeTab === 'x-discoveries' ? (
                <div className="discoveries-panel">
                  <div className="status-box">
                    <div className="status-main" role="status" aria-live="polite">
                      {matchedSummary}
                    </div>
                    <div className="status-sub">
                      截止 12/17 06:11 UTC · 新搜索限英语 · 24 小时内 · 点赞超过 200
                    </div>
                  </div>

                  <div className="filter-bar">
                    <div className="segmented-control" role="group" aria-label="时间范围">
                      <button
                        type="button"
                        aria-pressed={range === 'today'}
                        className={range === 'today' ? 'seg-btn is-active' : 'seg-btn'}
                        onClick={() => setRange('today')}
                      >
                        本期新增
                      </button>
                      <button
                        type="button"
                        aria-pressed={range === 'history'}
                        className={range === 'history' ? 'seg-btn is-active' : 'seg-btn'}
                        onClick={() => setRange('history')}
                      >
                        全部历史
                      </button>
                    </div>

                    <div className="category-select-wrap">
                      <select
                        aria-label="按发现类别筛选"
                        className="category-select"
                        value={category}
                        onChange={(event) => setCategory(event.target.value)}
                      >
                        <option value="">全部类别</option>
                        <option value="工具">工具</option>
                        <option value="游戏">游戏</option>
                        <option value="测验">测验</option>
                      </select>
                      <span className="category-chevron">
                        <ChevronDownIcon />
                      </span>
                    </div>

                    <div className="search-field">
                      <span className="search-icon">
                        <SearchIcon />
                      </span>
                      <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="搜索简介、原文、ID 或网址"
                        aria-label="搜索发现类推文"
                        className="search-input"
                      />
                    </div>
                  </div>

                  <div className="discovery-surface">
                    {filteredItems.length === 0 ? (
                      <div className="discovery-empty">当前筛选条件下暂无链接发现记录。</div>
                    ) : (
                      <ul className="discovery-list" role="list">
                        {filteredItems.map((item) => (
                          <li key={item.id} className="discovery-row" role="listitem">
                            <div className="discovery-col-summary">
                              <div className="discovery-meta">
                                {item.category} · {item.likes} 赞
                              </div>
                              <div className="discovery-title-row">
                                <span className="discovery-summary">{item.summary}</span>
                                <a
                                  href={item.postUrl}
                                  target="_blank"
                                  rel="noopener noreferrer nofollow"
                                  className="x-post-pill"
                                >
                                  <span>X 原帖</span>
                                  <ExternalLinkIcon size={11} />
                                </a>
                              </div>
                            </div>

                            <div className="discovery-col-links">
                              {item.links.map((link) =>
                                link.short ? (
                                  <a
                                    key={link.href}
                                    href={link.href}
                                    target="_blank"
                                    rel="noopener noreferrer nofollow"
                                    className="short-link-box"
                                  >
                                    <span>{link.label}</span>
                                    <ExternalLinkIcon size={12} />
                                  </a>
                                ) : (
                                  <a
                                    key={link.href}
                                    href={link.href}
                                    target="_blank"
                                    rel="noopener noreferrer nofollow"
                                    className="product-link"
                                  >
                                    <span>{link.label}</span>
                                    <ExternalLinkIcon size={12} />
                                  </a>
                                )
                              )}
                            </div>

                            {item.extraPosts.length > 0 ? (
                              <details className="discovery-extra">
                                <summary>另 {item.extraPosts.length} 条原帖</summary>
                                <div className="discovery-extra-list">
                                  {item.extraPosts.map((post) => (
                                    <div key={post.id} className="discovery-extra-item">
                                      <a
                                        href={post.postUrl}
                                        target="_blank"
                                        rel="noopener noreferrer nofollow"
                                        className="extra-post-link"
                                      >
                                        X 原帖 · {post.likes} 赞
                                      </a>
                                      <span className="extra-post-domain">{post.domain}</span>
                                    </div>
                                  ))}
                                </div>
                              </details>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : (
                <div className="placeholder-panel">
                  当前仅聚焦展示「X 链接发现」视图；可点击顶部「X 链接发现」标签返回。
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
