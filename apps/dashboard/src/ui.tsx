import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Bot,
  Boxes,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Command,
  Cpu,
  Gauge,
  GitBranch,
  Layers3,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type Event = {
  id: string;
  feature: string;
  tenant: string;
  model: string;
  cost: number | null;
  status: string;
  mode: string;
  source: string;
  created_at: string;
};
type Feature = {
  feature: string;
  spend: number;
  requests: number;
  failures: number;
  outcomes: number;
  cost_per_outcome: number | null;
};
type Data = {
  spend: number;
  requests: number;
  successful_outcomes: number;
  failed_requests: number;
  cost_per_outcome: number | null;
  input_tokens: number;
  output_tokens: number;
  budget: {
    limit: number | null;
    reserved: number | null;
    utilization: number | null;
  };
  estimated_avoided_usd: number;
  features: Feature[];
  models: {
    model: string;
    requests: number;
    spend: number | null;
    outcomes: number;
  }[];
  tenants: {
    tenant: string;
    requests: number;
    spend: number | null;
    outcomes: number;
  }[];
  runs: {
    run: string;
    feature: string;
    requests: number;
    failures: number;
    spend: number | null;
    outcomes: number;
    last_seen: string;
  }[];
  time_series: { bucket: string; feature: string; spend: number | null }[];
  recent_events: Event[];
  source_disclosure: string;
};
const API = import.meta.env.VITE_ANALYTICS_URL ?? "http://localhost:8000";
const nav = [
  {
    group: "WORKSPACE",
    items: [
      ["Overview", Gauge],
      ["Live Control Room", Activity],
      ["Agent Runs", Bot],
      ["Outcomes", Sparkles],
    ],
  },
  {
    group: "ECONOMICS",
    items: [
      ["Features", Layers3],
      ["Tenants", Boxes],
      ["Models", Cpu],
      ["Usage Explorer", Terminal],
    ],
  },
  {
    group: "ENFORCEMENT",
    items: [
      ["Budgets", Wallet],
      ["Policies", Shield],
      ["Routing", GitBranch],
      ["Enforcement Log", ShieldAlert],
    ],
  },
  {
    group: "OPTIMIZATION",
    items: [
      ["Experiments", Sparkles],
      ["Policy Simulator", SlidersHorizontal],
    ],
  },
  {
    group: "ADMINISTRATION",
    items: [
      ["Pricing Registry", Layers3],
      ["Telemetry Sources", Activity],
      ["Reports", Clock3],
      ["Settings", Settings],
    ],
  },
] as const;
const money = (n: number) => {
  const digits = n !== 0 && Math.abs(n) < 0.01 ? 4 : 2;
  return (
    "$" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  );
};
export default function App() {
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [page, setPage] = useState("Overview"),
    [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(""),
    [toast, setToast] = useState("");
  const refresh = () =>
    fetch(`${API}/api/v1/analytics/overview`)
      .then((r) => {
        if (!r.ok) throw Error("Analytics service is unavailable");
        return r.json();
      })
      .then((d) => {
        setData(d);
        setError("");
      })
      .catch((e) => setError(String(e.message || e)));
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
      if (e.key === "Escape") setSearch("");
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  const features = useMemo(() => data?.features ?? [], [data]);
  const reportDate = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  })
    .format(new Date())
    .toUpperCase();
  const hourly = useMemo(() => {
    const bins = new Map<string, number>();
    for (const point of data?.time_series ?? []) {
      if (point.spend == null) continue;
      bins.set(point.bucket, (bins.get(point.bucket) ?? 0) + point.spend);
    }
    return [...bins.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-24)
      .map(([, v]) => v);
  }, [data]);
  const chartLine = useMemo(() => {
    if (!hourly.length) return "";
    const maxValue = Math.max(...hourly, 0.01);
    const pts = hourly.map(
      (v, i) =>
        `${hourly.length === 1 ? 390 : (i * 780) / (hourly.length - 1)},${175 - (v / maxValue) * 145}`,
    );
    return `M${pts.join(" L")}`;
  }, [hourly]);
  const chartArea = chartLine ? `${chartLine} L780 190 L0 190 Z` : "";
  return (
    <div className="shell">
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <Shield size={19} />
          </div>
          <span>
            token<span className="brand-strong">guard</span>
          </span>
          <button
            className="icon mobile-close"
            onClick={() => setMobile(false)}
            aria-label="Close navigation"
          >
            <X />
          </button>
        </div>
        <button className="workspace">
          <div className="org-mark">N</div>
          <div className="org-text">
            <b>Northstar AI</b>
            <small>Enterprise workspace</small>
          </div>
          <ChevronDown size={15} />
        </button>
        <div className="env">
          <i />
          PRODUCTION <span>SIMULATED PROVIDER</span>
        </div>
        <nav>
          {nav.map((section) => (
            <div className="nav-group" key={section.group}>
              <div className="nav-label">{section.group}</div>
              {section.items.map(([label, Icon]) => (
                <button
                  key={label}
                  onClick={() => {
                    setPage(label);
                    setMobile(false);
                  }}
                  className={`nav-item ${page === label ? "active" : ""}`}
                >
                  <Icon size={17} />
                  <span>{label}</span>
                  {label === "Live Control Room" && <i className="live-dot" />}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help">
            <CircleHelp size={16} />
            <span>Documentation</span>
            <ArrowUpRight size={13} />
          </div>
          <div className="profile">
            <div className="avatar">AM</div>
            <div>
              <b>Alex Morgan</b>
              <small>FinOps administrator</small>
            </div>
            <ChevronDown size={15} />
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="scrim"
          onClick={() => setMobile(false)}
          aria-label="Close menu"
        />
      )}
      <main className="main">
        <header className="topbar">
          <button
            className="icon menu-toggle"
            onClick={() => setMobile(true)}
            aria-label="Open navigation"
          >
            <Layers3 />
          </button>
          <div className="crumb">
            Workspace <ChevronRight size={14} />
            <b>{page}</b>
          </div>
          <div className="top-actions">
            <button
              className="search-box"
              onClick={() => document.getElementById("global-search")?.focus()}
            >
              <Search size={15} />
              <span>Search anything...</span>
              <kbd>
                <Command size={11} /> K
              </kbd>
            </button>
            <span className="divider" />
            <button
              className="icon notification"
              onClick={() => setToast("You’re all caught up.")}
              aria-label="Notifications"
            >
              <Bell size={18} />
              <i />
            </button>
            <div className="avatar top-avatar">AM</div>
          </div>
        </header>
        <div className="content">
          <div className="page-head">
            <div>
              <div className="eyebrow">
                {reportDate} <span className="sep">/</span> LAST 24 HOURS
              </div>
              <h1>
                {page === "Overview" ? "Your agents, under control." : page}
              </h1>
              <p className="subtitle">
                {page === "Overview"
                  ? "A clear view of what your AI is costing — and what it’s doing about it."
                  : pageDescription(page)}
              </p>
            </div>
            <div className="head-actions">
              <button className="select-btn" onClick={refresh}>
                <Clock3 size={15} />
                Last 24 hours
                <ChevronDown size={14} />
              </button>
              <button
                className="primary-btn"
                onClick={() => setPage("Live Control Room")}
              >
                <Activity size={15} />
                Open control room
              </button>
            </div>
          </div>
          {error && (
            <div className="error-banner">
              <ShieldAlert size={17} />
              <div>
                <b>Analytics service unavailable</b>
                <span>
                  {error} · Start the local stack with <code>make dev</code>.
                </span>
              </div>
              <button onClick={refresh}>Retry</button>
            </div>
          )}
          <div className="disclosure">
            <span className="disclosure-icon">
              <Activity size={15} />
            </span>
            <div>
              <b>Offline demonstration environment</b>
              <span>
                Provider activity and token costs below are simulated. No
                external inference provider is connected.
              </span>
            </div>
            <button
              onClick={() =>
                setToast(
                  "This workspace uses reproducible synthetic telemetry.",
                )
              }
            >
              Learn more <ArrowUpRight size={13} />
            </button>
          </div>
          {page === "Overview" ? (
            <>
              <section className="metrics" aria-label="Key financial metrics">
                <Metric
                  label="ESTIMATED SPEND"
                  value={data ? money(data.spend) : "—"}
                  trend="Simulated usage"
                  kind="neutral"
                  icon={<Wallet />}
                  foot={
                    data
                      ? `${data.requests.toLocaleString()} requests processed`
                      : ""
                  }
                />
                <Metric
                  label="COST / SUCCESSFUL OUTCOME"
                  value={
                    data && data.cost_per_outcome != null
                      ? money(data.cost_per_outcome)
                      : "—"
                  }
                  trend="Failed attempts included"
                  kind="good"
                  icon={<Sparkles />}
                  foot={
                    data
                      ? `${data.successful_outcomes} successful outcomes`
                      : ""
                  }
                />
                <Metric
                  label="BUDGET UTILIZATION"
                  value={
                    data && data.budget.utilization != null
                      ? `${(data.budget.utilization * 100).toFixed(1)}%`
                      : "—"
                  }
                  trend={
                    data && data.budget.limit != null
                      ? `${money(Math.max(0, data.budget.limit - data.spend))} remaining`
                      : ""
                  }
                  kind="warning"
                  icon={<Gauge />}
                  foot={
                    data && data.budget.limit != null
                      ? `${money(data.budget.limit)} daily limit`
                      : ""
                  }
                  progress={data?.budget.utilization ?? undefined}
                />
                <Metric
                  label="ESTIMATED AVOIDED"
                  value={data ? money(data.estimated_avoided_usd) : "—"}
                  trend="No realized savings claimed"
                  kind="indigo"
                  icon={<Shield />}
                  foot="No modeled savings reported"
                />
              </section>
              <div className="overview-grid">
                <section className="panel spend-panel">
                  <div className="panel-head">
                    <div>
                      <div className="section-title">Spend trend</div>
                      <div className="section-sub">
                        Persisted estimated cost, hourly · USD
                      </div>
                    </div>
                    <button
                      className="select-btn compact"
                      onClick={() => setPage("Features")}
                    >
                      View breakdown
                      <ArrowUpRight size={13} />
                    </button>
                  </div>
                  <div className="chart-legend">
                    <span>
                      <i className="legend-a" />
                      All features
                    </span>
                  </div>
                  <div
                    className="chart"
                    role="img"
                    aria-label="Persisted estimated expenditure by hour over the last 24 hours"
                  >
                    <div className="axis-labels">
                      <span>Peak</span>
                      <span>75%</span>
                      <span>50%</span>
                      <span>25%</span>
                      <span>$0</span>
                    </div>
                    <div className="chart-draw">
                      <div className="gridline l1" />
                      <div className="gridline l2" />
                      <div className="gridline l3" />
                      <div className="gridline l4" />
                      <svg
                        viewBox="0 0 780 190"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient
                            id="area1"
                            x1="0"
                            x2="0"
                            y1="0"
                            y2="1"
                          >
                            <stop
                              offset="0"
                              stopColor="#818cf8"
                              stopOpacity=".28"
                            />
                            <stop
                              offset="1"
                              stopColor="#818cf8"
                              stopOpacity=".01"
                            />
                          </linearGradient>
                        </defs>
                        {hourly.length > 0 && (
                          <>
                            <path d={chartArea} fill="url(#area1)" />
                            <path
                              d={chartLine}
                              fill="none"
                              stroke="#929aff"
                              strokeWidth="2.5"
                              vectorEffect="non-scaling-stroke"
                            />
                          </>
                        )}
                      </svg>
                      <div className="xlabels">
                        <span>24h ago</span>
                        <span>18h</span>
                        <span>12h</span>
                        <span>6h</span>
                        <span>NOW</span>
                      </div>
                    </div>
                  </div>
                  <div className="chart-note">
                    <span>
                      <i />
                      Source: persisted usage events
                    </span>
                    <span>{hourly.length} hourly buckets</span>
                  </div>
                </section>
                <section className="panel budget-panel">
                  <div className="panel-head">
                    <div>
                      <div className="section-title">Budget health</div>
                      <div className="section-sub">
                        Configured daily workspace policy
                      </div>
                    </div>
                    <button
                      className="icon"
                      onClick={() => setPage("Budgets")}
                      aria-label="Open budgets"
                    >
                      <ArrowUpRight size={16} />
                    </button>
                  </div>
                  <div className="budget-total">
                    <b>{data ? money(data.spend) : "—"}</b>
                    <span>
                      of{" "}
                      {data?.budget.limit != null
                        ? money(data.budget.limit)
                        : "not configured"}
                    </span>
                  </div>
                  <div className="budget-bar">
                    <i
                      style={{
                        width: `${Math.min(100, (data?.budget.utilization ?? 0) * 100)}%`,
                      }}
                    />
                  </div>
                  <div className="budget-caption">
                    <span>
                      <i />
                      Observed spend
                    </span>
                    <span>
                      {data?.budget.utilization != null
                        ? `${(data.budget.utilization * 100).toFixed(1)}%`
                        : ""}
                    </span>
                  </div>
                  <div className="budget-list">
                    {features.slice(0, 4).map((f, i) => (
                      <div className="budget-row" key={f.feature}>
                        <div
                          className="feature-icon"
                          style={{
                            color: ["#b4a1ff", "#58cbb6", "#f4ba61", "#6ab6ee"][
                              i
                            ],
                          }}
                        >
                          {
                            [<Bot />, <Terminal />, <Layers3 />, <Activity />][
                              i
                            ]
                          }
                        </div>
                        <div className="budget-label">
                          <b>{pretty(f.feature)}</b>
                          <div className="mini-bar">
                            <i
                              style={{
                                width: `${Math.max(8, Math.min(100, (100 * f.spend) / (data?.spend || 1)))}%`,
                                background: [
                                  "#8b7df2",
                                  "#36b89f",
                                  "#e8ad52",
                                  "#58a6de",
                                ][i],
                              }}
                            />
                          </div>
                        </div>
                        <strong>{money(f.spend)}</strong>
                      </div>
                    ))}
                  </div>
                  <button
                    className="text-link"
                    onClick={() => setPage("Budgets")}
                  >
                    Review configured budget <ArrowUpRight size={13} />
                  </button>
                </section>
              </div>
              <section className="panel feature-panel">
                <div className="panel-head">
                  <div>
                    <div className="section-title">Feature economics</div>
                    <div className="section-sub">
                      Where spend meets successful outcomes
                    </div>
                  </div>
                  <button
                    className="select-btn compact"
                    onClick={() => setPage("Features")}
                  >
                    View all features
                    <ArrowUpRight size={13} />
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>FEATURE</th>
                        <th>REQUESTS</th>
                        <th>FAILED</th>
                        <th>ESTIMATED SPEND</th>
                        <th>COST / OUTCOME</th>
                        <th>OUTCOMES</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {features.map((f, i) => (
                        <tr key={f.feature}>
                          <td>
                            <div className="feature-name">
                              <span className={`feature-badge b${i % 4}`}>
                                {
                                  [
                                    <Bot />,
                                    <Terminal />,
                                    <Layers3 />,
                                    <Activity />,
                                  ][i % 4]
                                }
                              </span>
                              <div>
                                <b>{pretty(f.feature)}</b>
                                <small>production · 24h</small>
                              </div>
                            </div>
                          </td>
                          <td>{f.requests.toLocaleString()}</td>
                          <td>
                            <span className="failure">{f.failures}</span>
                          </td>
                          <td className="money">{money(f.spend)}</td>
                          <td className="money">
                            {f.cost_per_outcome == null
                              ? "—"
                              : money(f.cost_per_outcome)}
                          </td>
                          <td>{f.outcomes}</td>
                          <td>
                            <button
                              className="icon"
                              onClick={() => setPage("Features")}
                              aria-label={`Inspect ${pretty(f.feature)}`}
                            >
                              <ChevronRight size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!data && (
                        <tr>
                          <td colSpan={7} className="empty">
                            Waiting for persisted analytics…
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="table-footer">
                  <span>
                    Top {features.length} features · source: persisted usage
                    events
                  </span>
                  <button onClick={() => setPage("Usage Explorer")}>
                    Explore usage <ArrowUpRight size={13} />
                  </button>
                </div>
              </section>
              <section className="panel events-panel">
                <div className="panel-head">
                  <div>
                    <div className="section-title">Recent usage events</div>
                    <div className="section-sub">
                      Persisted telemetry; retrospective events cannot block the
                      request that produced them.
                    </div>
                  </div>
                  <button
                    className="select-btn compact"
                    onClick={() => setPage("Usage Explorer")}
                  >
                    Explore usage
                    <ArrowUpRight size={13} />
                  </button>
                </div>
                <div className="event-list">
                  {data?.recent_events.slice(0, 5).map((e) => (
                    <div className="event-row" key={e.id}>
                      <div
                        className={`event-symbol ${e.status === "failed" ? "red" : ""}`}
                      >
                        {e.status === "failed" ? (
                          <ShieldAlert />
                        ) : (
                          <ArrowDownRight />
                        )}
                      </div>
                      <div className="event-main">
                        <b>
                          {e.status === "failed"
                            ? "Request failure observed"
                            : "Usage event observed"}
                        </b>
                        <span>
                          <code>{e.id}</code> ·{" "}
                          {pretty(e.feature || "unattributed")} ·{" "}
                          {e.tenant || "unattributed"}
                        </span>
                      </div>
                      <span className="model-pill">{e.model}</span>
                      <span className="event-cost">
                        {e.cost == null ? "Unpriced" : money(e.cost)}
                      </span>
                      <span className="simulated-tag">
                        {e.source.toUpperCase()}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="events-footer">
                  <span>
                    <i />
                    Synced from persisted events
                  </span>
                  <button onClick={refresh}>
                    Refresh events <ArrowUpRight size={13} />
                  </button>
                </div>
              </section>
              <footer>
                <span>
                  TokenGuard <b>0.1.0</b> · Runtime expenditure control
                </span>
                <span>
                  USD · Costs are estimates from versioned demo rates ·{" "}
                  <button
                    onClick={() =>
                      setToast(
                        data?.source_disclosure || "Data source unavailable",
                      )
                    }
                  >
                    Data methodology
                  </button>
                </span>
              </footer>
            </>
          ) : (
            <DetailPage page={page} data={data} />
          )}
        </div>
      </main>
      <input
        id="global-search"
        className={`global-search ${search ? "shown" : ""}`}
        placeholder="Search features, runs, tenants…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onBlur={() => setTimeout(() => setSearch(""), 200)}
        aria-label="Search workspace"
      />
      {toast && (
        <div className="toast">
          <span>{toast}</span>
          <button onClick={() => setToast("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
function pretty(s: string) {
  return s.replaceAll("-", " ").replace(/\b\w/g, (x) => x.toUpperCase());
}
function pageDescription(page: string) {
  return (
    (
      {
        "Live Control Room":
          "Monitor the latest persisted telemetry. This screen has no live provider or enforcement controls connected.",
        "Agent Runs": "Inspect runs attributed in persisted usage events.",
        Outcomes:
          "Compare the cost of successful outcomes, including failed attempt costs.",
        Features: "Compare feature spend and business outcome efficiency.",
        Tenants: "Review tenant attribution in the persisted usage events.",
        Models: "Review model request and estimated cost totals.",
        "Usage Explorer": "Search the persisted usage events.",
        Budgets: "Review the analytics demo policy and its observed usage.",
        "Enforcement Log":
          "Review authoritative admission decisions. Retrospective spans are not enforcement decisions.",
      } as Record<string, string>
    )[page] ??
    "This section is not connected to a persisted control-plane API in this build."
  );
}
function DetailPage({ page, data }: { page: string; data: Data | null }) {
  const [filter, setFilter] = useState("");
  if (!data)
    return (
      <section className="panel detail-panel">
        <div className="empty">Waiting for persisted analytics…</div>
      </section>
    );
  const filterRows = <T extends object>(rows: T[], key: (row: T) => string) =>
    rows.filter((row) => key(row).toLowerCase().includes(filter.toLowerCase()));
  if (page === "Features")
    return (
      <TablePage
        title="Feature economics"
        caption="All estimates come from persisted usage events. Failures are included in total feature cost."
        columns={[
          "Feature",
          "Requests",
          "Failures",
          "Est. spend",
          "Successful outcomes",
          "Cost / outcome",
        ]}
        rows={filterRows(data.features, (r) => r.feature).map((r) => [
          pretty(r.feature),
          r.requests,
          r.failures,
          money(r.spend),
          r.outcomes,
          r.cost_per_outcome == null ? "Unpriced" : money(r.cost_per_outcome),
        ])}
        filter={filter}
        setFilter={setFilter}
      />
    );
  if (page === "Models")
    return (
      <TablePage
        title="Model usage"
        caption="Model counts and cost totals from persisted telemetry; no provider invoice reconciliation is available."
        columns={["Served model", "Requests", "Estimated spend", "Outcomes"]}
        rows={filterRows(data.models, (r) => r.model).map((r) => [
          r.model,
          r.requests,
          r.spend == null ? "Unpriced" : money(r.spend),
          r.outcomes,
        ])}
        filter={filter}
        setFilter={setFilter}
      />
    );
  if (page === "Tenants")
    return (
      <TablePage
        title="Tenant attribution"
        caption="Unattributed events are retained in the unattributed row."
        columns={["Tenant", "Requests", "Estimated spend", "Outcomes"]}
        rows={filterRows(data.tenants, (r) => r.tenant).map((r) => [
          r.tenant,
          r.requests,
          r.spend == null ? "Unpriced" : money(r.spend),
          r.outcomes,
        ])}
        filter={filter}
        setFilter={setFilter}
      />
    );
  if (page === "Agent Runs")
    return (
      <TablePage
        title="Attributed agent runs"
        caption="Run totals combine all persisted events grouped under each run and feature."
        columns={[
          "Run",
          "Feature",
          "Requests",
          "Failures",
          "Estimated spend",
          "Outcomes",
          "Last seen",
        ]}
        rows={filterRows(data.runs, (r) => `${r.run} ${r.feature}`).map((r) => [
          r.run,
          pretty(r.feature || "unattributed"),
          r.requests,
          r.failures,
          r.spend == null ? "Unpriced" : money(r.spend),
          r.outcomes,
          new Date(r.last_seen).toLocaleString(),
        ])}
        filter={filter}
        setFilter={setFilter}
      />
    );
  if (page === "Outcomes")
    return (
      <TablePage
        title="Outcome efficiency"
        caption="Cost per outcome is feature estimated spend divided by distinct successful outcome IDs; failed attempts remain in spend."
        columns={[
          "Feature",
          "Successful outcomes",
          "Estimated spend",
          "Cost / outcome",
        ]}
        rows={filterRows(data.features, (r) => r.feature).map((r) => [
          pretty(r.feature),
          r.outcomes,
          money(r.spend),
          r.cost_per_outcome == null
            ? "No successful outcomes"
            : money(r.cost_per_outcome),
        ])}
        filter={filter}
        setFilter={setFilter}
      />
    );
  if (page === "Usage Explorer")
    return (
      <TablePage
        title="Persisted usage events"
        caption="Retrospective telemetry measures past usage; it cannot block the request that produced it."
        columns={[
          "Event",
          "Source",
          "Feature",
          "Tenant",
          "Model",
          "Estimated cost",
          "Observed at",
        ]}
        rows={filterRows(
          data.recent_events,
          (r) => `${r.id} ${r.feature} ${r.tenant} ${r.model} ${r.source}`,
        ).map((r) => [
          r.id,
          r.source.toUpperCase(),
          pretty(r.feature || "unattributed"),
          r.tenant || "unattributed",
          r.model || "Unreported",
          r.cost == null ? "Unpriced" : money(r.cost),
          new Date(r.created_at).toLocaleString(),
        ])}
        filter={filter}
        setFilter={setFilter}
      />
    );
  if (page === "Budgets")
    return (
      <section className="panel detail-panel">
        <div className="panel-head">
          <div>
            <div className="section-title">Daily demonstration policy</div>
            <div className="section-sub">
              Read from the analytics policy store; gateway PostgreSQL admission
              state is separate.
            </div>
          </div>
        </div>
        <div className="detail-kpis">
          <div className="detail-kpi">
            <small>Configured limit</small>
            <b>
              {data.budget.limit == null
                ? "Not configured"
                : money(data.budget.limit)}
            </b>
          </div>
          <div className="detail-kpi">
            <small>Observed estimated spend</small>
            <b>{money(data.spend)}</b>
          </div>
          <div className="detail-kpi">
            <small>Observed utilization</small>
            <b>
              {data.budget.utilization == null
                ? "Not available"
                : `${(data.budget.utilization * 100).toFixed(1)}%`}
            </b>
          </div>
        </div>
        <div className="detail-note">
          <ShieldAlert size={16} />
          This stored sample policy does not represent or modify the gateway's
          PostgreSQL enforcement budget.
        </div>
      </section>
    );
  if (page === "Enforcement Log")
    return (
      <section className="panel detail-panel">
        <div className="section-title">
          No enforcement decisions are persisted in this build
        </div>
        <p className="section-sub">
          The available sample records are retrospective usage telemetry. They
          cannot prevent, throttle, or reroute provider requests. Review them in
          Usage Explorer.
        </p>
      </section>
    );
  if (page === "Live Control Room")
    return (
      <section className="panel detail-panel">
        <div className="panel-head">
          <div>
            <div className="section-title">Offline telemetry playback</div>
            <div className="section-sub">
              Refreshes from persisted synthetic events every ten seconds. No
              live provider calls are made.
            </div>
          </div>
        </div>
        <div className="detail-kpis">
          <div className="detail-kpi">
            <small>Persisted requests</small>
            <b>{data.requests}</b>
          </div>
          <div className="detail-kpi">
            <small>Observed spend</small>
            <b>{money(data.spend)}</b>
          </div>
          <div className="detail-kpi">
            <small>Active runs</small>
            <b>{data.runs.length}</b>
          </div>
        </div>
        <div className="detail-note">
          <Activity size={16} />
          Live admission actions and upstream health are not connected yet. No
          control action is being simulated as real.
        </div>
      </section>
    );
  if (page === "Routing")
    return (
      <TablePage
        title="Observed model distribution"
        caption="This is historical distribution only; model routing policy and compatibility checks are not wired in this build."
        columns={["Model", "Requests", "Estimated spend"]}
        rows={data.models.map((r) => [
          r.model,
          r.requests,
          r.spend == null ? "Unpriced" : money(r.spend),
        ])}
      />
    );
  return (
    <section className="panel detail-panel">
      <div className="section-title">{page} data is not connected</div>
      <p className="section-sub">
        No persisted {page.toLowerCase()} records or management endpoint exists
        in this implementation slice. See the implementation checklist for
        remaining product work.
      </p>
    </section>
  );
}
function TablePage({
  title,
  caption,
  columns,
  rows,
  filter,
  setFilter,
}: {
  title: string;
  caption: string;
  columns: string[];
  rows: (string | number)[][];
  filter?: string;
  setFilter?: (value: string) => void;
}) {
  return (
    <section className="panel detail-panel">
      <div className="panel-head">
        <div>
          <div className="section-title">{title}</div>
          <div className="section-sub">{caption}</div>
        </div>
        {setFilter && (
          <input
            className="table-search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter rows"
            aria-label="Filter rows"
          />
        )}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c}>{c.toUpperCase()}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className="empty" colSpan={columns.length}>
                  No matching persisted rows.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span>{rows.length} persisted rows</span>
        <span>Simulated event data · Estimated costs</span>
      </div>
    </section>
  );
}
function Metric({
  label,
  value,
  trend,
  kind,
  icon,
  foot,
  progress,
}: {
  label: string;
  value: string;
  trend: string;
  kind: string;
  icon: React.ReactNode;
  foot: string;
  progress?: number;
}) {
  return (
    <article className="metric">
      <div className="metric-top">
        <span>{label}</span>
        <span className={`metric-icon ${kind}`}>{icon}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className={`metric-trend ${kind}`}>
        {kind === "good" ? (
          <ArrowDownRight />
        ) : kind === "warning" ? (
          <ArrowUpRight />
        ) : null}
        {trend}
      </div>
      {progress !== undefined && (
        <div className="metric-progress">
          <i style={{ width: `${Math.min(100, progress * 100)}%` }} />
        </div>
      )}
      <div className="metric-foot">{foot}</div>
    </article>
  );
}
