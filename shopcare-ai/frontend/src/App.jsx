import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft, ArrowLeft, ArrowRight, Bell, Check, CheckCheck, ChevronDown, CircleHelp,
  Clock3, Headphones, LayoutDashboard, LogOut, MessageCircle, Package, Plus, Search,
  Send, ShieldCheck, Sparkles, Ticket as TicketIcon, X,
} from "./icons.jsx";
import { api, getToken, saveToken } from "./api";

const money = (amount) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount || 0);
const shortDate = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not delivered";
const statusClass = (status = "") => `status status-${status.toLowerCase().replaceAll("_", "-")}`;
const normalizedStatus = (status = "") => status.toLowerCase();
const statusLabel = (status = "") => status.replaceAll("_", " ");
const statusColors = {
  DELIVERED: { color: "#28704a", background: "#eaf6ed" },
  IN_PROCESS: { color: "#8a6413", background: "#fff5d8" },
  REFUND_PENDING: { color: "#9a5c12", background: "#fff0dc" },
  REFUND_COMPLETED: { color: "#28704a", background: "#eaf6ed" },
  REPLACEMENT_REQUESTED: { color: "#5e56a7", background: "#eeecff" },
  CANCELLED: { color: "#766f67", background: "#f1efec" },
};
const returnWindows = { electronics: 7, apparel: 30, home: 14 };
function orderEligibility(order) {
  const status = order.status.toUpperCase();
  if (status === "REFUND_COMPLETED") return { text: "Refund Completed", tone: "done" };
  if (status === "REFUND_PENDING") return { text: "Admin Approval Pending", tone: "pending" };
  if (status === "REPLACEMENT_REQUESTED") return { text: "Replacement Requested · Keep Tags Attached", tone: "replacement" };
  if (status === "CANCELLED") return { text: "Order Cancelled", tone: "muted" };
  if (status === "IN_PROCESS") return { text: "Cancellation Eligible · Keep Tags Attached", tone: "eligible" };
  const elapsed = order.delivery_date ? Math.floor((Date.now() - new Date(`${order.delivery_date}T00:00:00`).getTime()) / 86400000) : 0;
  const window = returnWindows[order.category.toLowerCase()] ?? 30;
  return elapsed > window
    ? { text: "Return Date Passed · Replacement Only (Keep Tags Attached)", tone: "replacement" }
    : { text: "Return Eligible · Keep Tags Attached", tone: "eligible" };
}
const statusStyle = (status) => statusColors[status.toUpperCase()] || {};

function Brand({ compact = false }) {
  return <div className={`brand ${compact ? "brand-compact" : ""}`}><span className="brand-mark"><Headphones size={19} strokeWidth={2.2} /></span><span>shopcare<span className="brand-dot">.</span></span></div>;
}

function AuthScreen({ onAuthenticated, notice }) {
  const [registering, setRegistering] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await api(registering ? "/api/auth/register" : "/api/auth/login", { method: "POST", body: JSON.stringify(form) });
      saveToken(result.access_token);
      onAuthenticated(result.user);
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <main className="auth-page">
    <div className="auth-left">
      <div className="auth-brand"><Brand /></div>
      <div className="auth-copy">
        <div className="eyebrow"><Sparkles size={14} /> YOUR PERSONAL SUPPORT DESK</div>
        <h1>Good support<br />feels <span>personal.</span></h1>
        <p>Get quick answers, track your orders, and get the help you need — all in one place.</p>
        <div className="auth-perks"><div><Check size={16} /> Answers in moments</div><div><ShieldCheck size={16} /> Your account, always private</div></div>
      </div>
      <div className="auth-foot">Here for every little thing. <span>© 2026 ShopCare</span></div>
    </div>
    <div className="auth-right">
      <div className="auth-form-wrap">
        <div className="form-kicker">{registering ? "LET'S GET YOU STARTED" : "WELCOME BACK"}</div>
        <h2>{registering ? "Create your account" : "Sign in to ShopCare"}</h2>
        <p className="form-subtitle">{registering ? "A little account goes a long way." : "Your orders and conversations are right where you left them."}</p>
        <form onSubmit={submit} className="auth-form">
          {registering && <label>Your name<input autoComplete="name" required minLength="2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Alex Morgan" /></label>}
          <label>Email address<input type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" /></label>
          <label>Password<input type="password" autoComplete={registering ? "new-password" : "current-password"} required minLength={registering ? 10 : 1} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={registering ? "At least 10 characters" : "Enter your password"} /></label>
          {notice && <div className="alert alert-error" role="alert">{notice}</div>}
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <button className="button button-dark button-wide" disabled={busy}>{busy ? "One moment..." : registering ? "Create account" : "Sign in"} <ArrowRight size={17} /></button>
        </form>
        <div className="form-switch">{registering ? "Already have an account?" : "New to ShopCare?"} <button onClick={() => { setRegistering(!registering); setError(""); }}> {registering ? "Sign in" : "Create an account"}</button></div>
        <div className="demo-hint"><CircleHelp size={15} /><span>Demo customer: <b>customer@demo.com</b> / <b>Customer123!</b><br />Support admin: <b>admin@demo.com</b> / <b>Admin123!</b></span></div>
      </div>
    </div>
  </main>;
}

function App() {
  const [user, setUser] = useState(null);
  const [authNotice, setAuthNotice] = useState("");
  const [authLoading, setAuthLoading] = useState(Boolean(getToken()));
  const [orders, setOrders] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [escalations, setEscalations] = useState([]);
  const [selected, setSelected] = useState(null);
  const [composerOrder, setComposerOrder] = useState(null);
  const [messages, setMessages] = useState([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState("home");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const workspaceRequest = useRef(0);
  const sessionGeneration = useRef(0);

  const isAdmin = user?.role === "admin";
  const flash = (message) => { setSuccess(message); window.setTimeout(() => setSuccess(""), 3800); };
  const loadWorkspace = useCallback(async (silent = false) => {
    const requestId = ++workspaceRequest.current;
    if (!silent) { setLoading(true); setError(""); }
    try {
      const [ticketData, orderData, refundData, escalationData] = await Promise.all([
        api("/api/tickets"), isAdmin ? Promise.resolve([]) : api("/api/orders"), api("/api/refunds"),
        isAdmin ? api("/api/escalations") : Promise.resolve([]),
      ]);
      if (requestId !== workspaceRequest.current || !getToken()) return;
      setTickets(ticketData); setOrders(orderData); setRefunds(refundData);
      if (isAdmin) setEscalations(escalationData);
      setSelected((current) => current && ticketData.find((ticket) => ticket.id === current.id) || current);
    } catch (issue) {
      if (requestId === workspaceRequest.current && getToken()) setError(issue.message);
    } finally { if (requestId === workspaceRequest.current) setLoading(false); }
  }, [isAdmin]);

  useEffect(() => {
    if (!getToken()) { setAuthLoading(false); return; }
    api("/api/auth/me").then(setUser).catch(() => { saveToken(null); setUser(null); }).finally(() => setAuthLoading(false));
  }, []);
  useEffect(() => { if (user) loadWorkspace(); }, [user, loadWorkspace]);
  useEffect(() => {
    if (!user) return undefined;
    const timer = window.setInterval(() => loadWorkspace(true), 10000);
    return () => window.clearInterval(timer);
  }, [user, loadWorkspace]);

  async function openTicket(ticket) {
    const requestId = sessionGeneration.current;
    setSelected(ticket); setView(isAdmin ? "ticket" : "chat"); setError("");
    try {
      const ticketMessages = await api(`/api/tickets/${ticket.id}/messages`);
      if (requestId === sessionGeneration.current && getToken()) setMessages(ticketMessages);
    } catch (issue) { if (requestId === sessionGeneration.current && getToken()) setError(issue.message); }
  }
  async function refreshSelected() {
    if (!selected) return;
    const requestId = sessionGeneration.current;
    try {
      const ticketMessages = await api(`/api/tickets/${selected.id}/messages`);
      if (requestId === sessionGeneration.current && getToken()) setMessages(ticketMessages);
    } catch (issue) { if (requestId === sessionGeneration.current && getToken()) setError(issue.message); }
  }
  async function signOut() {
    workspaceRequest.current += 1;
    sessionGeneration.current += 1;
    let logoutIssue = "";
    try { await api("/api/auth/logout", { method: "POST" }); }
    catch (issue) { logoutIssue = `Signed out, but the seeded demo data could not be reset: ${issue.message}`; }
    saveToken(null);
    setUser(null);
    setAuthNotice(logoutIssue);
    setSelected(null);
    setComposerOrder(null);
    setMessages([]);
    setTickets([]);
    setOrders([]);
    setRefunds([]);
    setEscalations([]);
    setSearch("");
    setFilter("all");
    setView("home");
    setLoading(false);
    setError("");
    setSuccess("");
  }

  if (authLoading) return <div className="boot-screen"><span className="loader" /> Loading your support desk...</div>;
  if (!user) return <AuthScreen notice={authNotice} onAuthenticated={(authenticated) => { setAuthNotice(""); setUser(authenticated); }} />;

  const activeTickets = tickets.filter((ticket) => !["resolved", "closed"].includes(normalizedStatus(ticket.status)));
  const visibleTickets = tickets.filter((ticket) => (filter === "all" || normalizedStatus(ticket.status) === filter) && (!search || `${ticket.subject} ${ticket.category} #${ticket.id}`.toLowerCase().includes(search.toLowerCase())));
  const pendingEscalations = escalations.filter((item) => item.decision === "pending" || item.decision === "more_information");

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="sidebar-brand"><Brand /></div>
      <div className="workspace-label">{isAdmin ? "SUPPORT WORKSPACE" : "YOUR WORKSPACE"}</div>
      <nav className="side-nav">
        <button className={view === "home" ? "nav-item active" : "nav-item"} onClick={() => { setView("home"); setSelected(null); }}><LayoutDashboard size={18} /> Overview</button>
        <button className={view === "tickets" || view === "ticket" || view === "chat" ? "nav-item active" : "nav-item"} onClick={() => { setView("tickets"); setSelected(null); }}><TicketIcon size={18} /> {isAdmin ? "All tickets" : "My conversations"}<span className="nav-count">{isAdmin ? tickets.length : activeTickets.length}</span></button>
        {isAdmin && <button className={view === "escalations" ? "nav-item active" : "nav-item"} onClick={() => { setView("escalations"); setSelected(null); }}><Bell size={18} /> Escalations{pendingEscalations.length > 0 && <span className="nav-alert">{pendingEscalations.length}</span>}</button>}
      </nav>
      <div className="sidebar-bottom">
        <div className="support-card"><div className="support-icon"><MessageCircle size={17} /></div><div><strong>Need a hand?</strong><span>We're right here.</span></div><ArrowRight size={16} /></div>
        <div className="user-card"><div className="avatar">{user.name?.slice(0, 1).toUpperCase()}</div><div className="user-info"><strong>{user.name}</strong><span>{isAdmin ? "Support team" : "Customer"}</span></div><button className="icon-button" aria-label="Sign out" onClick={signOut}><LogOut size={17} /></button></div>
      </div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{view === "home" ? "Overview" : view === "escalations" ? "Escalations" : view === "chat" ? "Conversation" : selected ? `Ticket #${selected.id}` : isAdmin ? "All tickets" : "My conversations"}</b></div><div className="topbar-right"><div className="live-status"><span /> All systems operational</div><div className="top-avatar">{user.name?.slice(0, 1).toUpperCase()}</div></div></header>
      <div className="page-content">
        {error && <div className="alert alert-error page-alert" role="alert"><CircleHelp size={17} />{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
        {success && <div className="alert alert-success page-alert" role="status"><Check size={17} />{success}</div>}
        {view === "home" && <HomeView user={user} isAdmin={isAdmin} orders={orders} tickets={tickets} refunds={refunds} escalations={pendingEscalations} loading={loading} onCreate={() => { setComposerOrder(null); setView("new-ticket"); }} onOrderTicket={(order) => { setComposerOrder(order); setView("new-ticket"); }} onTicket={openTicket} onEscalations={() => setView("escalations")} />}
        {view === "new-ticket" && <NewTicket initialOrder={composerOrder} onCancel={() => setView("home")} orders={orders} onCreate={async (payload) => {
          const requestId = sessionGeneration.current;
          try {
            const created = await api("/api/tickets", { method: "POST", body: JSON.stringify(payload) });
            if (requestId !== sessionGeneration.current || !getToken()) return;
            setComposerOrder(null); await loadWorkspace(); await openTicket(created); flash("Your conversation is ready.");
          }
          catch (issue) { if (requestId === sessionGeneration.current && getToken()) setError(issue.message); }
        }} />}
        {view === "tickets" && <TicketList tickets={visibleTickets} isAdmin={isAdmin} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} onOpen={openTicket} onCreate={() => { setComposerOrder(null); setView("new-ticket"); }} loading={loading} />}
        {(view === "chat" || view === "ticket") && selected && <Conversation ticket={selected} messages={messages} orders={orders} refunds={refunds} isAdmin={isAdmin} onBack={() => { setView("tickets"); setSelected(null); }} onSend={async (content, internal = false) => {
          const requestId = sessionGeneration.current;
          try {
            const result = await api(internal ? `/api/tickets/${selected.id}/notes` : `/api/tickets/${selected.id}/messages`, { method: internal ? "POST" : "POST", body: JSON.stringify({ content }) });
            if (requestId !== sessionGeneration.current || !getToken()) return;
            if (internal) setMessages([...messages, result]); else setMessages(result);
            if (!internal) {
              await loadWorkspace(true);
              if (!getToken()) return;
              const refreshRequestId = sessionGeneration.current;
              const refreshedTicket = await api(`/api/tickets/${selected.id}`);
              if (refreshRequestId === sessionGeneration.current && getToken()) setSelected(refreshedTicket);
            }
          } catch (issue) {
            if (requestId === sessionGeneration.current && getToken()) setError(issue.message);
            throw issue;
          }
        }} onStatus={async (status) => {
          try { const updated = await api(`/api/tickets/${selected.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }); setSelected(updated); await loadWorkspace(); flash("Ticket status updated."); }
          catch (issue) { setError(issue.message); }
        }} onEscalate={async (decision, note) => {
          const item = escalations.find((entry) => entry.ticket_id === selected.id && ["pending", "more_information"].includes(entry.decision));
          if (!item) return;
          try { await api(`/api/escalations/${item.id}`, { method: "PATCH", body: JSON.stringify({ decision, internal_note: note }) }); await loadWorkspace(true); setSelected(await api(`/api/tickets/${selected.id}`)); flash("Escalation review saved."); }
          catch (issue) { setError(issue.message); }
        }} onRefresh={refreshSelected} />}
        {view === "escalations" && <EscalationList items={escalations} tickets={tickets} onTicket={(ticket) => openTicket(ticket)} onReview={async (item, decision, note) => {
          try { await api(`/api/escalations/${item.id}`, { method: "PATCH", body: JSON.stringify({ decision, internal_note: note }) }); await loadWorkspace(); flash("Escalation review saved."); }
          catch (issue) { setError(issue.message); }
        }} loading={loading} />}
      </div>
    </main>
  </div>;
}

function PageHeading({ kicker, title, description, action }) {
  return <div className="page-heading"><div><div className="eyebrow">{kicker}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function HomeView({ user, isAdmin, orders, tickets, refunds, escalations, loading, onCreate, onOrderTicket, onTicket, onEscalations }) {
  const recentTickets = [...tickets].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 4);
  return <>
    <PageHeading kicker={isAdmin ? "SUPPORT OVERVIEW" : `GOOD ${new Date().getHours() < 12 ? "MORNING" : "AFTERNOON"}, ${user.name.split(" ")[0].toUpperCase()}`} title={isAdmin ? "Support overview" : "Your support desk"} description={isAdmin ? "A clear view of what needs your team's attention." : "Everything you need, all in one friendly place."} action={isAdmin ? <button className="button button-dark" onClick={onEscalations}><Bell size={16} /> Review escalations</button> : <button className="button button-dark" onClick={onCreate}><Plus size={17} /> Start a conversation</button>} />
    {isAdmin ? <div className="stats-grid">
      <StatCard label="Open tickets" value={tickets.filter((t) => ["open", "in_progress", "escalated"].includes(normalizedStatus(t.status))).length} note="Need a response" icon={<TicketIcon size={18} />} tone="mint" />
      <StatCard label="Needs review" value={escalations.length} note="Pending escalations" icon={<Bell size={18} />} tone="peach" />
      <StatCard label="Refund requests" value={refunds.filter((r) => normalizedStatus(r.status) === "pending").length} note="Awaiting a decision" icon={<ArrowDownLeft size={18} />} tone="lavender" />
    </div> : <div className="stats-grid">
      <StatCard label="Recent orders" value={orders.length} note="Your purchases" icon={<Package size={18} />} tone="mint" />
      <StatCard label="Open conversations" value={tickets.filter((t) => !["resolved", "closed"].includes(normalizedStatus(t.status))).length} note="We're on it" icon={<MessageCircle size={18} />} tone="peach" />
      <StatCard label="Refunds in progress" value={refunds.filter((r) => normalizedStatus(r.status) === "pending").length} note="We'll keep you posted" icon={<ArrowDownLeft size={18} />} tone="lavender" />
    </div>}
    {loading ? <div className="loading-panel"><span className="loader" /> Loading your workspace...</div> : <div className={`home-grid ${isAdmin ? "admin-home-grid" : ""}`}>
      {!isAdmin && <section className="panel orders-panel"><div className="panel-heading"><div><span className="section-kicker">YOUR PURCHASES</span><h2>All ordered items</h2></div><span className="soft-count">{orders.length} total</span></div>
        {orders.length ? <div className="order-list" style={{ display: "grid", gap: 12 }}>{orders.map((order) => {
          const eligibility = orderEligibility(order);
          const status = order.status.toUpperCase();
          const pillColors = eligibility.tone === "eligible" || eligibility.tone === "done"
            ? { color: "#28704a", background: "#eaf6ed" }
            : eligibility.tone === "pending" ? { color: "#9a5c12", background: "#fff0dc" }
              : eligibility.tone === "replacement" ? { color: "#5e56a7", background: "#eeecff" }
                : { color: "#766f67", background: "#f1efec" };
          return <article className="order-card" key={order.id} style={{ padding: 14, border: "1px solid #ece9e3", borderRadius: 12 }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 11 }}>
              <div className="product-glyph"><Package size={20} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{order.item_name}</strong>
                <div className="order-meta" style={{ marginTop: 4, color: "#77736d", fontSize: 12 }}>
                  {order.category} · {order.order_number || `ORD-${order.id}`} · {money(order.total_amount)}
                </div>
                <div style={{ marginTop: 4, color: "#77736d", fontSize: 12 }}>
                  {order.delivery_date ? `Delivery date: ${shortDate(order.delivery_date)}` : "Delivery date: In process"}
                </div>
              </div>
              <span className={statusClass(status)} style={statusStyle(status)}>{statusLabel(status).toUpperCase()}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
              <span className={`policy-eligibility policy-${eligibility.tone}`} style={{ ...pillColors, borderRadius: 20, padding: "6px 9px", fontSize: 11, fontWeight: 600 }}>{eligibility.text}</span>
              <button className="button button-outline" onClick={() => onOrderTicket(order)}>Raise Ticket / Return</button>
            </div>
          </article>;
        })}</div> : <EmptyState icon={<Package />} title="No orders just yet" detail="Your purchases will show up here." /> }
        <div className="panel-footnote"><ShieldCheck size={15} /> Only you can see your order details.</div>
      </section>}
      {!isAdmin && <RefundsPanel refunds={refunds} />}
      <section className="panel conversations-panel"><div className="panel-heading"><div><span className="section-kicker">{isAdmin ? "TEAM QUEUE" : "WE'RE HERE FOR YOU"}</span><h2>{isAdmin ? "Recent tickets" : "Recent conversations"}</h2></div><button className="text-button" onClick={() => isAdmin ? onEscalations() : onCreate()}>{isAdmin ? "Review queue" : "New conversation"} <ArrowRight size={15} /></button></div>
        {recentTickets.length ? <div className="conversation-list">{recentTickets.map((ticket) => <button className="conversation-row" key={ticket.id} onClick={() => onTicket(ticket)}><div className="ticket-glyph"><MessageCircle size={19} /></div><div className="conversation-copy"><strong>{ticket.subject}</strong><span>#{ticket.id} · {ticket.category}</span></div><span className={statusClass(ticket.status)}>{statusLabel(ticket.status)}</span><ArrowRight size={16} className="row-arrow" /></button>)}</div> : <EmptyState icon={<MessageCircle />} title="A clean slate" detail="Start a conversation whenever you need us." />}
      </section>
      {isAdmin && <section className="panel admin-queue-panel"><div className="panel-heading"><div><span className="section-kicker">HUMAN REVIEW</span><h2>Escalations</h2></div><span className="soft-count">{escalations.length} pending</span></div>{escalations.length ? escalations.slice(0, 4).map((item) => <div className="escalation-mini" key={item.id}><div className="priority-dot" /><div><strong>Ticket #{item.ticket_id}</strong><span>{item.summary}</span></div><span className="priority-label">{item.priority}</span></div>) : <EmptyState icon={<CheckCheck />} title="All caught up" detail="No escalations need review." />}</section>}
      <section className="help-banner"><div className="banner-sparkle"><Sparkles size={21} /></div><div><strong>{isAdmin ? "Every conversation is a chance to help." : "A real person is always one message away."}</strong><span>{isAdmin ? "Review escalated requests and leave clear internal notes for your team." : "Ask ShopCare AI for an instant answer, or let us know if you'd prefer a human."}</span></div>{!isAdmin && <button className="button button-light" onClick={onCreate}>Get help <ArrowRight size={16} /></button>}</section>
    </div>}
  </>;
}

function RefundsPanel({ refunds }) {
  return <section className="panel refunds-panel"><div className="panel-heading"><div><span className="section-kicker">ORDER UPDATES</span><h2>Refund requests</h2></div><span className="soft-count">{refunds.length} total</span></div>
    {refunds.length ? <div className="refund-list">{refunds.slice(0, 4).map((refund) => <div className="refund-row" key={refund.id}><div className="refund-icon"><ArrowDownLeft size={17} /></div><div className="refund-copy"><strong>Order #{refund.order_id}</strong><span>{refund.reason}</span></div><div className="refund-end"><b>{money(refund.amount)}</b><span className={statusClass(refund.status)}>{refund.status.replaceAll("_", " ")}</span></div></div>)}</div> : <EmptyState icon={<ArrowDownLeft />} title="No refund requests" detail="Any refund updates will be tracked here." />}
  </section>;
}

function StatCard({ label, value, note, icon, tone }) {
  return <div className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><div className="stat-label">{label}</div><div className="stat-bottom"><strong>{value}</strong><span>{note}</span></div></div>;
}

function TicketList({ tickets, isAdmin, search, setSearch, filter, setFilter, onOpen, onCreate, loading }) {
  return <><PageHeading kicker={isAdmin ? "SUPPORT INBOX" : "YOUR SUPPORT HISTORY"} title={isAdmin ? "All tickets" : "Conversations"} description={isAdmin ? "Search, filter and pick up where your customers left off." : "Your questions, answers and updates in one place."} action={!isAdmin && <button className="button button-dark" onClick={onCreate}><Plus size={17} /> New conversation</button>} />
    <section className="panel ticket-panel"><div className="ticket-toolbar"><div className="searchbox"><Search size={17} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by subject, category or ID" /></div><div className="filter-wrap"><span>Show:</span><select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">All statuses</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="escalated">Escalated</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select><ChevronDown size={14} /></div></div>
      {loading ? <div className="loading-panel"><span className="loader" /> Loading conversations...</div> : tickets.length ? <div className="ticket-table"><div className="table-head"><span>CONVERSATION</span>{isAdmin && <span>CUSTOMER</span>}<span>PRIORITY</span><span>STATUS</span><span>CREATED</span><span /></div>{tickets.map((ticket) => <button className="table-row" key={ticket.id} onClick={() => onOpen(ticket)}><span className="ticket-name"><span className="table-ticket-icon"><MessageCircle size={16} /></span><span><b>{ticket.subject}</b><small>#{ticket.id} · {ticket.category}</small></span></span>{isAdmin && <span className="table-muted">Customer #{ticket.customer_id}</span>}<span><span className={`priority-pill priority-${ticket.priority}`}>{ticket.priority}</span></span><span><span className={statusClass(ticket.status)}>{statusLabel(ticket.status)}</span></span><span className="table-muted">{new Date(ticket.created_at).toLocaleDateString()}</span><ArrowRight size={16} className="row-arrow" /></button>)}</div> : <EmptyState icon={<TicketIcon />} title="Nothing to see here" detail={search ? "Try a different search or status." : "When conversations arrive, you'll find them here."} />}</section>
  </>;
}

function NewTicket({ onCancel, orders, onCreate, initialOrder }) {
  const [form, setForm] = useState(() => ({
    subject: initialOrder ? `Return or order help: ${initialOrder.item_name}` : "",
    description: initialOrder ? `I need help with ${initialOrder.order_number || `ORD-${initialOrder.id}`}.` : "",
    category: initialOrder ? "refund" : "order",
    order_id: initialOrder ? String(initialOrder.id) : "",
  }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(""); setBusy(true);
    try { await onCreate({ ...form, order_id: form.order_id ? Number(form.order_id) : null }); }
    catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  }
  return <><button className="back-link" onClick={onCancel}><ArrowLeft size={16} /> Back to overview</button><div className="new-ticket-layout"><div><div className="eyebrow">LET'S FIGURE THIS OUT TOGETHER</div><h1>How can we help?</h1><p className="lead-copy">Tell us a little about what's going on. Our AI assistant will take a first look, and a real person is always here if you need one.</p><div className="response-note"><Sparkles size={18} /><div><strong>Usually a reply in seconds</strong><span>ShopCare AI can answer questions about orders, returns and refunds right away.</span></div></div></div>
    <form className="panel ticket-form" onSubmit={submit}><div className="form-card-title"><span className="section-kicker">NEW CONVERSATION</span><h2>What's on your mind?</h2></div><label>Topic<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}><option value="order">Order & delivery</option><option value="refund">Return or refund</option><option value="product">Product help</option><option value="account">Account & billing</option><option value="other">Something else</option></select></label><label>Subject<input required minLength="4" maxLength="180" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="A short summary of your question" /></label><label>Order (optional)<select value={form.order_id} onChange={(e) => setForm({ ...form, order_id: e.target.value })}><option value="">Not about an order</option>{orders.map((order) => <option value={order.id} key={order.id}>{order.order_number || `ORD-${order.id}`} · {order.item_name} · {money(order.total_amount)}</option>)}</select></label><label>Tell us more<textarea required minLength="8" maxLength="5000" rows="5" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Share any details that might help us..." /></label>{error && <div className="alert alert-error">{error}</div>}<button className="button button-dark button-wide" disabled={busy}>{busy ? "Creating..." : "Start conversation"} <ArrowRight size={16} /></button><div className="privacy-line"><ShieldCheck size={14} /> Your conversation stays private.</div></form>
  </div></>;
}

const issueTypeOptions = [
  "Item arrived damaged",
  "Product is defective or not working",
  "Poor sound or product quality",
  "Wrong item received",
  "Product differs from its description",
  "Parts or accessories are missing",
  "Size or fit issue",
  "Other",
];

function Conversation({ ticket, messages, orders, refunds, isAdmin, onBack, onSend, onStatus, onEscalate, onRefresh }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [noteMode, setNoteMode] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState("");
  const [customIssue, setCustomIssue] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [expandedReview, setExpandedReview] = useState(false);
  const [fetchedOrder, setFetchedOrder] = useState(null);
  useEffect(() => {
    setSelectedIssue("");
    setCustomIssue("");
  }, [ticket.id]);
  useEffect(() => {
    if (isAdmin && ticket.order_id) api(`/api/admin/orders/${ticket.order_id}`).then(setFetchedOrder).catch(() => setFetchedOrder(null));
    else setFetchedOrder(null);
  }, [isAdmin, ticket.order_id, ticket.status]);
  const order = isAdmin ? fetchedOrder : orders.find((item) => item.id === ticket.order_id);
  const eligibility = order ? orderEligibility(order) : null;
  const isRefundEscalation = order?.status === "REFUND_PENDING";
  const orderStatus = order?.status.toUpperCase();
  const orderReference = order && (order.order_number || `ORD-${order.id}`);
  const latestAgentReply = [...messages].reverse().find((message) => message.sender_type === "agent");
  const latestAgentText = latestAgentReply?.content || "";
  const latestCustomerReply = [...messages].reverse().find((message) => message.sender_type === "customer");
  const declinedEligibilityAction = latestCustomerReply?.content.toLowerCase().includes("no, i'm just checking eligibility") || false;
  const awaitingTagConfirmation = /original brand\/price tags and packaging are intact/i.test(latestAgentText);
  const awaitingCancellationConfirmation = /select yes to confirm or no to keep the order/i.test(latestAgentText);
  const cancellationDeclined = latestAgentText.toLowerCase().startsWith("no problem—your order has not been cancelled");
  const refundForOrder = order && refunds.find((refund) => refund.order_id === order.id);
  const refundStatus = refundForOrder?.status.toUpperCase();
  const refundAlreadyInProgress = refundStatus === "PENDING" || refundStatus === "APPROVED";
  const refundWasRejected = refundStatus === "REJECTED";
  const latestCustomerText = latestCustomerReply?.content || "";
  const submittedIssue = /^issue:/i.test(latestCustomerText);
  const requestedHumanReview = /\b(human|support agent|support team|support admin|real person)\b/i.test(latestCustomerText);
  const customerReportedIssue = !submittedIssue && !requestedHumanReview
    && /\b(problem|issue|bad|poor|defect|not working|sound quality|quality|damaged|broken|wrong item|missing|uncomfortable)\b/i.test(latestCustomerText);
  const awaitingIssueSelection = !isAdmin && (
    /choose an issue type below/i.test(latestAgentText) || customerReportedIssue
  );
  const submitIssue = async () => {
    const issue = selectedIssue === "Other" ? customIssue.trim() : selectedIssue;
    if (!issue) return;
    if (await sendMessage(`Issue: ${issue}`)) {
      setSelectedIssue("");
      setCustomIssue("");
    }
  };
  let customerAction = null;
  if (!isAdmin && order && !awaitingIssueSelection) {
    if (orderStatus === "REFUND_COMPLETED" && submittedIssue) {
      customerAction = {
        message: "Thanks for explaining. This refund is already complete in the demo, so I can't promise another refund or replacement automatically. I can ask a Support Admin to review your product concern.",
        buttons: [{ label: "Ask a Support Admin to review", content: "Please ask a human support agent to review this product issue." }],
      };
    } else if (!refundAlreadyInProgress && orderStatus === "IN_PROCESS") {
      if (awaitingCancellationConfirmation) {
        customerAction = {
          message: "Confirm cancellation. A full refund will be issued if you choose Yes.",
          buttons: [
            { label: "Yes, cancel order", content: `Yes, cancel my order ${orderReference}.` },
            { label: "No, keep order", content: `No, keep my order ${orderReference}.` },
          ],
        };
      } else if (!cancellationDeclined) {
        customerAction = {
          message: "This order is eligible for pre-delivery cancellation and a full refund. Your order will not be cancelled until you confirm.",
          buttons: [{ label: "Request cancellation", content: `Cancel my order ${orderReference}.` }],
        };
      }
    } else if (!refundAlreadyInProgress && !declinedEligibilityAction && orderStatus === "DELIVERED" && eligibility?.tone === "replacement") {
      customerAction = {
        message: awaitingTagConfirmation
          ? "Confirm whether the original tags and packaging are intact."
          : "The return window has passed; replacement or exchange only. Would you like to request a replacement? Original tags and packaging must remain intact.",
        buttons: awaitingTagConfirmation
          ? [
            { label: "Yes, tags are intact", content: `Yes, the original brand/price tags and packaging are intact. I want a replacement for ${orderReference}.` },
            { label: "No, tags are not intact", content: "No, the original tags or packaging are not intact." },
          ]
          : [
            { label: "Yes, request replacement", content: `I want a replacement for ${orderReference}.` },
            { label: "No, not now", content: "No, I'm just checking eligibility." },
          ],
      };
    } else if (!refundAlreadyInProgress && !declinedEligibilityAction && orderStatus === "DELIVERED" && eligibility?.tone === "eligible") {
      customerAction = {
        message: awaitingTagConfirmation
          ? "Confirm whether the original tags and packaging are intact."
          : refundWasRejected
            ? "The refund request was rejected. You can request a replacement instead, provided the original tags and packaging are intact."
            : "This order is within its return window. Choose a return/refund or replacement request. Original tags and packaging must remain intact.",
        buttons: awaitingTagConfirmation
          ? [
            { label: "Yes, tags are intact", content: "Yes, the original brand/price tags and packaging are intact." },
            { label: "No, tags are not intact", content: "No, the original tags or packaging are not intact." },
          ]
          : refundWasRejected
            ? [
              { label: "Yes, request replacement", content: `I want a replacement for ${orderReference}.` },
              { label: "No, not now", content: "No, I'm just checking eligibility." },
            ]
            : [
              { label: "Yes, start return/refund", content: `I want to return ${orderReference}.` },
              { label: "Yes, request replacement", content: `I want a replacement for ${orderReference}.` },
              { label: "No, not now", content: "No, I'm just checking eligibility." },
            ],
      };
    }
  }
  async function sendMessage(content) {
    if (!content.trim() || busy) return;
    setBusy(true);
    try { await onSend(content.trim(), noteMode); setText(""); return true; }
    catch { /* The global page error presents the request failure. */ return false; }
    finally { setBusy(false); }
  }
  async function submit(event) {
    event.preventDefault();
    await sendMessage(text);
  }
  return <div className="conversation-page">
    <div className="conversation-titlebar"><button className="back-link" onClick={onBack}><ArrowLeft size={16} /> All conversations</button><div className="conversation-title"><div><div className="eyebrow">CONVERSATION #{ticket.id}</div><h1>{ticket.subject}</h1><div className="conversation-meta"><span className={statusClass(ticket.status)}>{statusLabel(ticket.status)}</span><span>{ticket.category}</span><span>Opened {new Date(ticket.created_at).toLocaleDateString()}</span></div></div>{isAdmin && <div className="status-control"><label htmlFor="ticket-status">Ticket status</label><select id="ticket-status" value={normalizedStatus(ticket.status)} onChange={(e) => onStatus(e.target.value)}><option value="open">Open</option><option value="in_progress">In progress</option><option value="escalated">Escalated</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select><ChevronDown size={14} /></div>}</div></div>
    <div className={`conversation-layout ${isAdmin ? "support-layout" : ""}`}><section className="panel chat-panel"><div className="chat-header"><div className="agent-avatar"><Sparkles size={17} /></div><div><strong>{isAdmin ? "Customer conversation" : "ShopCare assistant"}</strong><span>{isAdmin ? `Customer #${ticket.customer_id}` : "AI support · usually replies instantly"}</span></div><button className="icon-button" onClick={onRefresh} aria-label="Refresh messages"><Clock3 size={17} /></button></div>
      {!isAdmin && (ticket.status.toUpperCase() === "ESCALATED" || order?.status === "REFUND_PENDING") && <div className="alert alert-success" style={{ margin: "12px 18px 0" }} role="status"><Bell size={16} /> Refund request raised for Admin Approval. A Support Admin will review it shortly.</div>}
      {!isAdmin && order && eligibility?.tone === "replacement" && order.status === "DELIVERED" && <div className="alert alert-error" style={{ margin: "12px 18px 0" }} role="status"><ShieldCheck size={16} /> Return Date Passed · Replacement Only. Keep original tags and packaging intact.</div>}
      <div className="chat-messages">{messages.map((message) => <div className={`message-line ${message.sender_type === "customer" ? "message-own" : ""} ${message.sender_type === "internal" ? "message-internal" : ""}`} key={message.id}><div className="message-avatar">{message.sender_type === "customer" ? "Y" : message.sender_type === "internal" ? "N" : <Sparkles size={13} />}</div><div className="message-body"><div className="message-author">{message.sender_type === "customer" ? "You" : message.sender_type === "internal" ? "Internal note" : isAdmin ? "Support team" : "ShopCare assistant"} <span>{new Date(message.created_at).toLocaleString([], { hour: "numeric", minute: "2-digit", month: "short", day: "numeric" })}</span></div><div className="message-bubble">{message.content}</div></div></div>)}
      {awaitingIssueSelection && <div className="message-line"><div className="message-avatar"><Sparkles size={13} /></div><div className="message-body"><div className="message-author">ShopCare assistant</div><div className="message-bubble"><div>I'm sorry about the inconvenience. Which issue best describes what happened?</div><div role="group" aria-label="Product issue type" style={{ display: "grid", gap: 8, marginTop: 12 }}><label htmlFor="issue-type">Choose an issue</label><select id="issue-type" value={selectedIssue} onChange={(event) => setSelectedIssue(event.target.value)}><option value="">Choose an issue type</option>{issueTypeOptions.map((issue) => <option key={issue} value={issue}>{issue}</option>)}</select>{selectedIssue === "Other" && <input aria-label="Describe the product issue" value={customIssue} onChange={(event) => setCustomIssue(event.target.value)} placeholder="Briefly tell me what went wrong" maxLength={500} />}<button className="button button-dark" type="button" disabled={busy || !selectedIssue || (selectedIssue === "Other" && !customIssue.trim())} onClick={submitIssue}>Continue</button></div></div></div></div>}
      {customerAction && <div className="message-line"><div className="message-avatar"><Sparkles size={13} /></div><div className="message-body"><div className="message-author">ShopCare assistant</div><div className="message-bubble"><div>{customerAction.message}</div><div role="group" aria-label="Available support actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>{customerAction.buttons.map((button) => <button key={button.label} className="button button-outline" type="button" disabled={busy} onClick={() => sendMessage(button.content)}>{button.label}</button>)}</div></div></div></div>}
      {!messages.length && !ticket.order_id && <div className="message-line"><div className="message-avatar"><Sparkles size={13} /></div><div className="message-body"><div className="message-author">ShopCare assistant</div><div className="message-bubble">Hello! How can I assist you today? Please share your Order ID (for example, ORD-101) so I can check your order status and company return policy.</div></div></div>}
      {!messages.length && ticket.order_id && !customerAction && <EmptyState icon={<MessageCircle />} title="Your conversation starts here" detail="Send a message and we'll take it from there." />}
      </div>
      {isAdmin && <div className="chat-tools"><button className={!noteMode ? "tool-chip selected" : "tool-chip"} onClick={() => setNoteMode(false)}><MessageCircle size={14} /> Reply</button><button className={noteMode ? "tool-chip selected internal-chip" : "tool-chip"} onClick={() => setNoteMode(true)}><ShieldCheck size={14} /> Internal note</button></div>}
      <form className="chat-composer" onSubmit={submit}><textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={noteMode ? "Add a private note for your team..." : isAdmin ? "Write a helpful reply..." : "Type your message..."} rows="2" maxLength="4000" /><button className="send-button" disabled={busy || !text.trim()} aria-label={noteMode ? "Add internal note" : "Send message"}><Send size={17} /></button><div className="composer-foot">{noteMode ? "Only your support team can see internal notes." : "ShopCare AI can make mistakes. Please verify important details."}<span>{text.length}/4000</span></div></form>
    </section>
    <aside className="conversation-aside">
      <div className="panel context-panel"><div className="context-heading"><span className="section-kicker">TICKET DETAILS</span><TicketIcon size={17} /></div><div className="context-detail"><span>Ticket ID</span><strong>#{ticket.id}</strong></div><div className="context-detail"><span>Category</span><strong>{ticket.category}</strong></div><div className="context-detail"><span>Priority</span><span className={`priority-pill priority-${ticket.priority}`}>{ticket.priority}</span></div><div className="context-detail"><span>Opened</span><strong>{new Date(ticket.created_at).toLocaleDateString()}</strong></div></div>
      {ticket.order_id && <div className="panel context-panel"><div className="context-heading"><span className="section-kicker">LINKED ORDER</span><Package size={17} /></div>{order ? <><div className="linked-product"><div className="product-glyph"><Package size={21} /></div><div><strong>{order.item_name}</strong><span>{order.order_number || `ORD-${order.id}`}</span></div></div><div className="context-detail"><span>Order status</span><strong className={statusClass(order.status)} style={statusStyle(order.status)}>{statusLabel(order.status).toUpperCase()}</strong></div><div className="context-detail"><span>Delivery date</span><strong>{shortDate(order.delivery_date)}</strong></div><div className="context-detail"><span>Order total</span><strong>{money(order.total_amount)}</strong></div></> : <p className="muted-copy">{isAdmin ? "Order context isn't available." : "Order details are available in your dashboard."}</p>}</div>}
      {!isAdmin && <div className="policy-card"><div className="policy-icon"><ShieldCheck size={17} /></div><strong>Our promise to you</strong><p>Return windows vary by product category. Original tags and packaging must stay intact. Refunds over ₹5,000 receive Support Admin review.</p><span>Refunds are simulated for this demo.</span></div>}
      {isAdmin && <div className="panel admin-review-panel"><div className="context-heading"><span className="section-kicker">HUMAN REVIEW</span><Bell size={17} /></div><p>Review an escalation related to this case.</p><button className="button button-outline button-wide" onClick={() => setExpandedReview(!expandedReview)}>Review escalation</button>{expandedReview && <div className="review-actions"><textarea value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Decision note for the audit log" rows="3" /><div className="review-buttons"><button onClick={() => onEscalate("approved", reviewNote || "Approved after review.")}>{isRefundEscalation ? "Approve Refund" : "Approve"}</button><button onClick={() => onEscalate("rejected", reviewNote || "Rejected after review.")}>{isRefundEscalation ? "Reject Refund" : "Reject"}</button><button onClick={() => onEscalate("more_information", reviewNote || "More information requested.")}>Ask for info</button></div></div>}</div>}
    </aside>
    </div>
  </div>;
}

function EscalationList({ items, tickets, onTicket, onReview, loading }) {
  const [notes, setNotes] = useState({});
  return (
    <>
      <PageHeading
        kicker="HUMAN REVIEW QUEUE"
        title="Escalations"
        description="Give complex requests the thoughtful, human review they deserve."
      />
      <div className="escalation-list">
        {loading ? (
          <div className="loading-panel"><span className="loader" /> Loading escalations...</div>
        ) : items.length ? (
          items.map((item) => {
            const ticket = tickets.find((entry) => entry.id === item.ticket_id);
            const open = item.decision === "pending" || item.decision === "more_information";
            return (
              <article className="panel escalation-card" key={item.id}>
                <div className="escalation-card-top">
                  <div className="escalation-icon"><Bell size={18} /></div>
                  <div className="escalation-copy">
                    <div className="escalation-kicker">
                      ESCALATION #{item.id}{" "}
                      <span className={`priority-pill priority-${item.priority}`}>{item.priority}</span>
                    </div>
                    <h2>{ticket?.subject || `Ticket #${item.ticket_id}`}</h2>
                    <p>{item.summary}</p>
                  </div>
                  <span className={statusClass(item.decision)}>{item.decision.replaceAll("_", " ")}</span>
                </div>
                {item.internal_note && (
                  <div className="review-note"><b>Latest note:</b> {item.internal_note}</div>
                )}
                <div className="escalation-card-foot">
                  <span>Created {new Date(item.created_at).toLocaleString()}</span>
                  <button className="text-button" onClick={() => ticket && onTicket(ticket)}>
                    View conversation <ArrowRight size={15} />
                  </button>
                </div>
                {open && (
                  <div className="escalation-review">
                    <textarea
                      value={notes[item.id] || ""}
                      onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })}
                      placeholder="Add a note explaining your decision..."
                      rows="2"
                    />
                    <div>
                      <button className="review-button review-approved" onClick={() => onReview(item, "approved", notes[item.id] || "Approved after human review.")}>
                        <Check size={15} /> {item.refund_id ? "Approve Refund" : "Approve"}
                      </button>
                      <button className="review-button review-rejected" onClick={() => onReview(item, "rejected", notes[item.id] || "Rejected after human review.")}>
                        <X size={15} /> {item.refund_id ? "Reject Refund" : "Reject"}
                      </button>
                      <button className="review-button review-more" onClick={() => onReview(item, "more_information", notes[item.id] || "More information requested.")}>
                        Request info
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        ) : (
          <section className="panel empty-escalations">
            <EmptyState
              icon={<CheckCheck />}
              title="You're all caught up"
              detail="New escalations will appear here when the AI assistant needs a human decision."
            />
          </section>
        )}
      </div>
    </>
  );
}

function EmptyState({ icon, title, detail }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><strong>{title}</strong><span>{detail}</span></div>;
}

export default App;
