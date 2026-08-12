/* ============================================================
   Rozada prototype — application layer.

   Everything runs in memory. The three agents below implement the
   real logic from src/lib/agents/ as faithfully as a browser can:
   the Health Score formula and the Knowledge Gap clustering are
   ports of the actual code. The Routing Agent's retrieval is a
   keyword-overlap stand-in for the LLM call — flagged as such
   wherever it surfaces.
   ============================================================ */

(function () {
  "use strict";

  const S = window.SEED;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ========================================================
     State
     ======================================================== */

  let db, session, showGaps = true;

  const uid = (() => { let n = 0; return (p) => `${p}_${Date.now().toString(36)}${(n++).toString(36)}`; })();

  function build() {
    db = {
      clients: S.clients.map((c) => ({ ...c })),
      users: S.users.map((u) => ({ ...u })),
      kb: S.knowledgeBase.map((k) => ({ ...k })),
      runs: [], messages: [], aiLogs: [], tasks: [], reviews: [],
      healthScores: [], notifications: [], reports: S.reports.map((r) => ({ ...r })),
      audit: S.auditSeed.map((a) => ({ id: uid("al"), ...a, createdAt: S.ago(a.d) })),
      discoveries: S.discoveries.map((d) => ({
        ...d,
        frictionPoints: d.frictionPoints.map((f) => ({ ...f, compassDiscoveryId: d.id })),
        crossroads: d.crossroads ? { ...d.crossroads, compassDiscoveryId: d.id, clientId: d.clientId } : null,
      })),
    };

    // Replay the seeded question history through the real shapes.
    S.seedRuns.forEach((r) => {
      const runId = uid("wr");
      const at = S.ago(r.d);
      db.runs.push({ id: runId, clientId: r.c, type: "ROUTING_QUERY", status: "COMPLETED", startedAt: at, completedAt: at });
      const qId = uid("msg");
      db.messages.push({ id: qId, workflowRunId: runId, role: "USER", content: r.q, authorId: r.u, citedEntryId: null, createdAt: at });
      const aId = uid("msg");
      const answerText = r.a || `I'm not confident enough to answer this one. ${r.esc} I've opened a task so a human picks it up.`;
      db.messages.push({ id: aId, workflowRunId: runId, role: "AGENT", content: answerText, authorId: null, citedEntryId: r.cite, createdAt: at });
      db.aiLogs.push({
        id: uid("ai"), workflowRunId: runId, agent: "routing-agent", input: r.q,
        output: answerText, confidence: r.conf, citedEntryId: r.cite,
        model: "keyword-overlap (prototype stand-in)", createdAt: at,
      });
      if (!r.a) {
        db.tasks.push({
          id: uid("t"), clientId: r.c, workflowRunId: runId, reason: r.esc,
          status: "OPEN", assignedToId: null, createdAt: at, resolvedAt: null, question: r.q,
        });
      }
      if (r.r) {
        db.reviews.push({
          id: uid("rev"), messageId: aId, clientId: r.c, submittedById: r.u,
          usefulness: r.r.u, confidence: r.r.c, timeSavedMinutes: r.r.m, comment: r.r.t, createdAt: at,
        });
      }
    });

    // Seed a Health Score history that is internally consistent with the
    // current computed value, so the trend line is never a fiction.
    seedHistory("cl_acme", [-7, -4, -2, -3]);
    seedHistory("cl_north", [19, 16, 13]);
    seedHistory("cl_vantage", [8, 5, 3]);

    // The Northwind trail crosses the 10-point drop rule; fire it for real.
    const nh = history("cl_north");
    if (nh.length >= 2 && nh[1].score - nh[0].score >= 10) {
      const recipients = db.users.filter((u) => u.role === "ADMIN" || (u.role === "CLIENT_OWNER" && u.clientId === "cl_north"));
      recipients.forEach((u) =>
        db.notifications.push({
          id: uid("n"), recipientId: u.id, clientId: "cl_north", type: "HEALTH_SCORE_DROP",
          message: `Northwind Health's Health Score dropped from ${nh[1].score} to ${nh[0].score}.`,
          readAt: null, createdAt: S.ago(1),
        })
      );
    }
    // Vantage: paused, no activity inside its 21-day trigger.
    db.users.filter((u) => u.role === "ADMIN").forEach((u) =>
      db.notifications.push({
        id: uid("n"), recipientId: u.id, clientId: "cl_vantage", type: "CLIENT_INACTIVE",
        message: "Vantage Partners has had no activity for 46 days (trigger: 21).",
        readAt: null, createdAt: S.ago(2),
      })
    );
    db.notifications.push({
      id: uid("n"), recipientId: "u_admin", clientId: "cl_harbour", type: "CLIENT_INACTIVE",
      message: "Harbour & Finch's Crossroads Report has been presented for 15 days with no decision.",
      readAt: S.ago(3), createdAt: S.ago(6),
    });
  }

  function seedHistory(clientId, offsets) {
    const cur = computeHealthScore(clientId);
    offsets.forEach((off, i) =>
      db.healthScores.push({
        id: uid("hs"), clientId, score: Math.max(0, Math.min(100, cur.score + off)),
        avgUsefulness: null, avgConfidence: null, escalationRate: null,
        computedAt: S.ago((offsets.length - i) * 9 + 4),
      })
    );
    db.healthScores.push({ id: uid("hs"), clientId, ...cur, computedAt: S.ago(1) });
  }

  /* ========================================================
     Agents — ports of src/lib/agents/
     ======================================================== */

  // health-score-agent.ts: usefulness 40%, confidence 30%, (1 − escalation) 30%
  function computeHealthScore(clientId) {
    const revs = db.reviews.filter((r) => r.clientId === clientId);
    const runs = db.runs.filter((r) => r.clientId === clientId).length;
    const tasks = db.tasks.filter((t) => t.clientId === clientId).length;
    const avg = (k) => (revs.length ? revs.reduce((s, r) => s + r[k], 0) / revs.length : null);
    const avgUsefulness = avg("usefulness");
    const avgConfidence = avg("confidence");
    const escalationRate = runs > 0 ? tasks / runs : 0;
    const score = Math.round(
      ((avgUsefulness == null ? 3 : avgUsefulness) / 5) * 40 +
      ((avgConfidence == null ? 3 : avgConfidence) / 5) * 30 +
      (1 - Math.min(escalationRate, 1)) * 30
    );
    return { score, avgUsefulness, avgConfidence, escalationRate };
  }

  const history = (clientId) =>
    db.healthScores.filter((h) => h.clientId === clientId).sort((a, b) => new Date(b.computedAt) - new Date(a.computedAt));

  function recomputeHealthScore(clientId) {
    const prev = history(clientId)[0];
    const computed = computeHealthScore(clientId);
    db.healthScores.push({ id: uid("hs"), clientId, ...computed, computedAt: new Date().toISOString() });

    if (prev && prev.score - computed.score >= 10) {
      const cooled = db.notifications.some(
        (n) => n.clientId === clientId && n.type === "HEALTH_SCORE_DROP" && Date.now() - new Date(n.createdAt) < 24 * 3600 * 1000
      );
      if (!cooled) {
        const client = db.clients.find((c) => c.id === clientId);
        db.users
          .filter((u) => u.role === "ADMIN" || (u.role === "CLIENT_OWNER" && u.clientId === clientId))
          .forEach((u) =>
            db.notifications.push({
              id: uid("n"), recipientId: u.id, clientId, type: "HEALTH_SCORE_DROP",
              message: `${client.name}'s Health Score dropped from ${prev.score} to ${computed.score}.`,
              readAt: null, createdAt: new Date().toISOString(),
            })
          );
        toast(`Business rule fired — Health Score drop notified`);
      }
    }
    return computed;
  }

  const STOP = new Set(("a an the and or but if of for to in on at by is are was were do does did i we you they it my our your " +
    "how what when where who whom which why can could should would need needs must may might have has had get got " +
    "me my mine us this that these those there here about with without from into over under any some all each " +
    "please thanks am be been being as so not no yes than then out up down off very much many more most just").split(" "));

  const tokens = (s) =>
    String(s).toLowerCase().replace(/[^a-z0-9\s£$%-]/g, " ").split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));

  const CONFIDENCE_THRESHOLD = 0.55;

  // routing-agent.ts: retrieve over PUBLISHED entries, answer with a citation
  // or escalate. Retrieval here is keyword overlap, not an embedding/LLM call.
  function routeQuestion(question, clientId) {
    const corpus = db.kb.filter((k) => k.clientId === clientId && k.status === "PUBLISHED");
    const qs = tokens(question);
    const scored = corpus
      .map((entry) => {
        const et = new Set(tokens(entry.title + " " + entry.content));
        const titleT = new Set(tokens(entry.title));
        let hits = 0, titleHits = 0;
        qs.forEach((t) => { if (et.has(t)) hits++; if (titleT.has(t)) titleHits++; });
        const overlap = qs.length ? hits / qs.length : 0;
        return { entry, confidence: Math.min(0.96, overlap * 0.72 + (titleT.size ? (titleHits / titleT.size) * 0.4 : 0)), hits };
      })
      .sort((a, b) => b.confidence - a.confidence);

    const best = scored[0];
    const corpusNote = `${corpus.length} published ${corpus.length === 1 ? "entry" : "entries"} searched`;

    if (!best || best.confidence < CONFIDENCE_THRESHOLD || best.hits === 0) {
      return {
        escalated: true, confidence: best ? Number(best.confidence.toFixed(2)) : 0,
        citedEntry: null, corpusNote,
        answer: "I'm not confident enough to answer this from the published Knowledge Base, so I'm not going to guess. I've opened a task for a human to pick this up.",
        reason: `Best match scored ${(best ? best.confidence : 0).toFixed(2)}, below the ${CONFIDENCE_THRESHOLD} threshold.`,
      };
    }
    return {
      escalated: false, confidence: Number(best.confidence.toFixed(2)),
      citedEntry: best.entry, corpusNote,
      answer: firstRelevant(best.entry.content, qs),
      reason: null,
    };
  }

  function firstRelevant(content, qs) {
    const sentences = content.split(/(?<=[.!?])\s+/);
    const scored = sentences.map((s, i) => ({ s, i, n: tokens(s).filter((t) => qs.includes(t)).length }));
    const top = [...scored].sort((a, b) => b.n - a.n).filter((r) => r.n > 0).slice(0, 2);
    // Pick by relevance, then read back in the order the entry was written —
    // otherwise the answer opens mid-thought.
    return (top.length ? top.sort((a, b) => a.i - b.i).map((r) => r.s) : [sentences[0]]).join(" ");
  }

  // knowledge-gap-agent.ts: cluster open Tasks by keyword overlap.
  // Similarity is measured against each existing member, never against the
  // union of a cluster's tokens — a growing union drifts until unrelated
  // questions get swallowed by whichever cluster formed first.
  function clusterGaps() {
    const open = db.tasks.filter((t) => t.status === "OPEN");
    const clusters = [];
    open.forEach((task) => {
      const tt = tokens(task.question || task.reason);
      const found = clusters.find((c) =>
        c.members.some((m) => tt.filter((t) => m.has(t)).length >= 2)
      );
      if (found) { found.tasks.push(task); found.members.push(new Set(tt)); }
      else clusters.push({ id: uid("gc"), tasks: [task], members: [new Set(tt)] });
    });
    return clusters
      .map((c) => ({
        id: c.id,
        representativeQuestion: c.tasks[0].question || c.tasks[0].reason,
        count: c.tasks.length,
        taskIds: c.tasks.map((t) => t.id),
        clientNames: [...new Set(c.tasks.map((t) => clientName(t.clientId)))],
        oldestAt: c.tasks.map((t) => t.createdAt).sort()[0],
      }))
      .sort((a, b) => b.count - a.count || new Date(a.oldestAt) - new Date(b.oldestAt));
  }

  /* ========================================================
     Derived reads
     ======================================================== */

  const clientName = (id) => (db.clients.find((c) => c.id === id) || {}).name || "—";
  const userById = (id) => db.users.find((u) => u.id === id);
  const frictionScore = (f) => f.impact * f.frequency * f.fixabilityWithAI;
  const rankFriction = (list) => [...list].sort((a, b) => frictionScore(b) - frictionScore(a));

  function feedbackSummary(clientId) {
    const revs = db.reviews.filter((r) => r.clientId === clientId);
    if (!revs.length) return { reviewCount: 0 };
    const avg = (k) => revs.reduce((s, r) => s + r[k], 0) / revs.length;
    return {
      reviewCount: revs.length,
      avgUsefulness: avg("usefulness"),
      avgConfidence: avg("confidence"),
      totalTimeSavedMinutes: revs.reduce((s, r) => s + (r.timeSavedMinutes || 0), 0),
      recentComments: revs.filter((r) => r.comment).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 3),
      dist: [1, 2, 3, 4, 5].map((n) => ({ n, c: revs.filter((r) => r.usefulness === n).length })),
    };
  }

  function qaForUser(userId, limit) {
    const mine = db.messages.filter((m) => m.role === "USER" && m.authorId === userId);
    return mine
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limit || 50)
      .map((q) => {
        const answer = db.messages.find((m) => m.workflowRunId === q.workflowRunId && m.role === "AGENT");
        const log = db.aiLogs.find((l) => l.workflowRunId === q.workflowRunId);
        return {
          id: q.id, question: q.content, createdAt: q.createdAt, answer, log,
          citedEntry: answer && answer.citedEntryId ? db.kb.find((k) => k.id === answer.citedEntryId) : null,
          reviewed: answer ? db.reviews.some((r) => r.messageId === answer.id) : false,
        };
      });
  }

  const unreadCount = () => db.notifications.filter((n) => n.recipientId === session.id && !n.readAt).length;
  const myNotifications = () =>
    db.notifications.filter((n) => n.recipientId === session.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  function pipelineCounts() {
    return {
      discoveriesInProgress: db.discoveries.filter((d) => d.status === "DRAFT").length,
      reportsAwaitingDecision: db.discoveries.filter((d) => d.crossroads && ["DRAFT", "PRESENTED"].includes(d.crossroads.status)).length,
      decidedThisMonth: db.discoveries.filter(
        (d) => d.crossroads && d.crossroads.status === "DECIDED" && Date.now() - new Date(d.crossroads.decidedAt) < 30 * S.DAY
      ).length,
    };
  }

  /* ========================================================
     Formatting
     ======================================================== */

  const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const fmtDateTime = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  function relative(iso) {
    const d = Math.floor((Date.now() - new Date(iso)) / S.DAY);
    if (d <= 0) return "today";
    if (d === 1) return "yesterday";
    if (d < 30) return `${d} days ago`;
    const m = Math.floor(d / 30);
    return `${m} month${m === 1 ? "" : "s"} ago`;
  }
  function fmtMinutes(min) {
    if (min < 60) return `${min} min`;
    return `${Math.floor(min / 60)}h ${min % 60}m`;
  }
  const delta = (n) => `<span class="${n >= 0 ? "pos" : "neg"}">${n >= 0 ? "+" : ""}${n}</span>`;

  const ROLE_LABEL = {
    ADMIN: "Admin", CLIENT_OWNER: "Client Owner", STAFF: "Staff",
    EXECUTIVE: "Executive", PROSPECTIVE_CLIENT: "Prospective Client",
  };
  const STATUS_PILL = {
    ACTIVE: "pill-pos", PROSPECTIVE: "pill-accent", PAUSED: "pill-warn", CHURNED: "pill-neg",
    PUBLISHED: "pill-pos", DRAFT: "pill", STALE: "pill-warn",
    GENERATED: "pill-pos", ARCHIVED: "pill",
  };

  // Tag distinguishes what kind of gap this is: something unbuilt, something
  // deliberately out of scope, a known limitation, or a prototype shortcut.
  function gapNote(text, tag) {
    return `<div class="gap-note"><span class="gap-tag">${esc(tag || "Not built")}</span><span>${text}</span></div>`;
  }
  function widget(label, body, drives, extra) {
    return `<div class="card card-pad widget ${extra || ""}">
      <div class="widget-head"><span class="label">${esc(label)}</span></div>
      <div class="widget-body">${body}</div>
      ${drives ? `<p class="drives"><b>Drives:</b> ${esc(drives)}</p>` : ""}
    </div>`;
  }
  function emptyWidget(decision) {
    return `<p class="empty">No data yet.</p>`;
  }

  function trendChart(scores) {
    if (scores.length < 2) return "";
    const w = 300, h = 56, pad = 4;
    const min = Math.min(...scores) - 4, max = Math.max(...scores) + 4;
    const span = Math.max(1, max - min);
    const pts = scores.map((s, i) => [
      pad + (i * (w - pad * 2)) / (scores.length - 1),
      h - pad - ((s - min) / span) * (h - pad * 2),
    ]);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
    const last = pts[pts.length - 1];
    return `<svg class="trend" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img"
        aria-label="Health Score trend: ${scores.join(", ")}">
      <defs><linearGradient id="trendFade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#c2410c" stop-opacity=".14"/>
        <stop offset="100%" stop-color="#c2410c" stop-opacity="0"/>
      </linearGradient></defs>
      <path class="trend-area" d="${area}"/>
      <path class="trend-line" d="${line}"/>
      <circle class="trend-dot" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2"/>
    </svg>
    <div class="trend-marks"><span>${scores[0]}</span><span>${scores[scores.length - 1]}</span></div>`;
  }

  function sparkline(scores) {
    if (scores.length < 2) return "";
    const w = 60, h = 18;
    const min = Math.min(...scores), max = Math.max(...scores);
    const span = Math.max(1, max - min);
    const d = scores.map((s, i) => `${i ? "L" : "M"}${((i * w) / (scores.length - 1)).toFixed(1)},${(h - 2 - ((s - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
    const rising = scores[scores.length - 1] >= scores[0];
    return `<svg class="hgrid-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
      <path d="${d}" stroke="${rising ? "#047857" : "#b91c1c"}"/></svg>`;
  }

  /* ========================================================
     Shell
     ======================================================== */

  const NAV = {
    ADMIN: [
      { r: "#/admin", t: "Portfolio" },
      { r: "#/compass", t: "Compass Discovery" },
      { r: "#/gaps", t: "Knowledge gaps", count: () => clusterGaps().length, alert: true },
      { r: "#/kb", t: "Knowledge Base" },
      { r: "#/reports", t: "Reports" },
      { r: "#/notifications", t: "Notifications", count: unreadCount, alert: true },
    ],
    CLIENT_OWNER: [
      { r: "#/client-owner", t: "Overview" },
      { r: "#/ask", t: "Ask" },
      { r: "#/kb", t: "Knowledge Base" },
      { r: "#/reports", t: "Reports" },
      { r: "#/notifications", t: "Notifications", count: unreadCount, alert: true },
    ],
    STAFF: [
      { r: "#/staff", t: "Your activity" },
      { r: "#/ask", t: "Ask" },
      { r: "#/kb", t: "Knowledge Base" },
      { r: "#/notifications", t: "Notifications", count: unreadCount, alert: true },
    ],
    EXECUTIVE: [
      { r: "#/executive", t: "Executive summary" },
      { r: "#/reports", t: "Reports" },
      { r: "#/notifications", t: "Notifications", count: unreadCount, alert: true },
    ],
    PROSPECTIVE_CLIENT: [{ r: "#/prospect", t: "Your Crossroads Report" }],
  };

  const HOME = {
    ADMIN: "#/admin", CLIENT_OWNER: "#/client-owner", STAFF: "#/staff",
    EXECUTIVE: "#/executive", PROSPECTIVE_CLIENT: "#/prospect",
  };

  function initials(name) {
    return name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase();
  }

  function shell(crumbs, body, narrow) {
    const items = NAV[session.role] || [];
    const route = location.hash || HOME[session.role];
    const client = session.clientId ? db.clients.find((c) => c.id === session.clientId) : null;
    const unread = unreadCount();

    return `<div class="app">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark">Rozada</div>
          <div class="brand-sub">${client ? esc(client.name) : "Delivery team"}</div>
        </div>
        <nav class="nav-group" aria-label="Main">
          ${items.map((i) => {
            const active = route === i.r || (i.r !== "#/" && route.startsWith(i.r + "/"));
            const n = i.count ? i.count() : 0;
            return `<button class="nav-item" data-nav="${i.r}" ${active ? 'aria-current="page"' : ""}>
              <span class="nav-dot"></span>${esc(i.t)}
              ${n > 0 ? `<span class="nav-count ${i.alert ? "is-alert" : ""}">${n}</span>` : ""}
            </button>`;
          }).join("")}
        </nav>
        <div class="sidebar-foot">
          <div class="who">
            <div class="avatar">${initials(session.name)}</div>
            <div>
              <div class="who-name">${esc(session.name)}</div>
              <div class="who-role">${ROLE_LABEL[session.role]}</div>
            </div>
          </div>
          <button class="btn-quiet mt-12" data-act="signout">Sign out</button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <div class="crumb">${crumbs.map((c, i) =>
            i === crumbs.length - 1
              ? `<b>${esc(c.t)}</b>`
              : `<button class="btn-quiet" data-nav="${c.r}" style="color:var(--muted)">${esc(c.t)}</button><span class="crumb-div">/</span>`
          ).join("")}</div>
          <button class="bell" data-nav="#/notifications" aria-label="Notifications${unread ? `, ${unread} unread` : ""}">
            Notifications${unread ? `<span class="bell-badge">${unread}</span>` : ""}
          </button>
        </header>
        <div class="page ${narrow ? "page-narrow" : ""}">${body}</div>
      </div>
    </div>`;
  }

  /* ========================================================
     Screens
     ======================================================== */

  const SCREENS = {};

  /* ---- Login ---- */

  SCREENS.login = () => {
    const accounts = ["u_admin", "u_owner", "u_staff", "u_exec", "u_prospect"].map((id) => userById(id));
    return `<div class="login-wrap">
      <div class="login-aside">
        <div>
          <div class="brand-mark">Rozada</div>
          <h1 class="login-claim">Every operational problem runs through <em>one loop</em>. This is the platform that runs it.</h1>
          <div class="loop-chips">
            ${LOOP.map((s, i) => `<span class="loop-chip ${i < 5 ? "is-on" : ""}">${esc(s.name)}</span>`).join("")}
          </div>
        </div>
        <p class="small" style="color:#a8a29e;position:relative;z-index:1;max-width:44ch">
          Friction is identified, understood, fixed, measured, analysed and improved — then the loop repeats.
          The platform exists to run that loop, not the other way around.
        </p>
      </div>
      <div class="login-main">
        <div class="login-card">
          <h2 class="display" style="font-size:22px">Sign in</h2>
          <p class="lede small">Pick a seeded account to enter the prototype as that role.</p>
          <div class="stack mt-24">
            ${accounts.map((u) => `<button class="account" data-login="${u.id}">
              <div class="avatar">${initials(u.name)}</div>
              <div>
                <div class="account-name">${esc(u.name)}</div>
                <div class="account-mail">${esc(u.email)}</div>
              </div>
              <span class="pill account-role">${ROLE_LABEL[u.role]}</span>
            </button>`).join("")}
          </div>
          <div class="mt-24">${gapNote(
            "Real auth is a <code>jose</code>-signed cookie session with bcrypt hashing and a DAL choke point. This prototype skips the password step — role separation below is enforced by the same permission matrix.",
            "Prototype"
          )}</div>
        </div>
      </div>
    </div>`;
  };

  /* ---- The loop map (prototype orientation screen) ---- */

  const LOOP = [
    { name: "Friction", blurb: "Something costs more than it should. Nobody has named it yet.", screens: [{ t: "Compass Discovery — interview", r: "#/compass", p: "P4" }] },
    { name: "Identify", blurb: "Name it, score it on the fixed rubric, rank it against everything else.", screens: [{ t: "Friction Inventory", r: "#/compass/cd_harbour", p: "P4" }] },
    { name: "Understand", blurb: "Decide what happens: do nothing, fix it manually, or fix it with Rozada — and name the metric first.", screens: [{ t: "Crossroads Report", r: "#/compass/cd_harbour/crossroads", p: "P4" }] },
    { name: "Implement", blurb: "Stand up the corpus and put an agent in front of it.", screens: [{ t: "Knowledge Base", r: "#/kb", p: "P0" }, { t: "Ask — Routing Agent", r: "#/ask", p: "P1" }] },
    { name: "Measure", blurb: "Every answer gets rated. You can't improve what you don't measure.", screens: [{ t: "Review capture", r: "#/ask", p: "P2" }, { t: "Staff activity", r: "#/staff", p: "P2" }] },
    { name: "Analyse", blurb: "Roll the ratings into a score, historize it, and put a baseline next to every result.", screens: [{ t: "Health Score", r: "#/client-owner", p: "P5" }, { t: "Reports", r: "#/reports", p: "P6" }] },
    { name: "Improve", blurb: "Cluster what the agent couldn't answer, and close the gaps by hand.", screens: [{ t: "Knowledge-gap backlog", r: "#/gaps", p: "P3" }] },
    { name: "Repeat", blurb: "Back to the top with a better corpus and a moved number.", screens: [{ t: "Portfolio overview", r: "#/admin", p: "P4" }] },
  ];

  SCREENS.map = () => `
    <div class="page-head">
      <h1 class="display">The loop, and where each screen sits in it</h1>
      <p class="lede">Rozada's methodology is one cycle: friction → identify → understand → implement → measure → analyse → improve → repeat.
      Every screen in this prototype serves a stage. Click any screen to jump straight to it.</p>
    </div>
    <div class="card card-pad">
      <div class="loop-track">
        ${LOOP.map((s, i) => `<div class="loop-stage">
          <div>
            <div class="loop-stage-name">
              <span class="loop-idx">${String(i + 1).padStart(2, "0")}</span>
              <span class="loop-title">${esc(s.name)}</span>
            </div>
          </div>
          <div>
            <p class="small" style="color:var(--muted)">${esc(s.blurb)}</p>
            <div class="loop-screens">
              ${s.screens.map((sc) => `<button class="screen-chip" data-nav="${sc.r}">${esc(sc.t)}<span class="phase">${sc.p}</span></button>`).join("")}
            </div>
          </div>
        </div>`).join("")}
      </div>
    </div>
    <p class="meta mt-16">Phase markers match the build roadmap: P0 foundations · P1 Routing Agent · P2 measurement · P3 Knowledge Gap Agent · P4 Compass &amp; Crossroads · P5 Health Score &amp; rules · P6 reporting.</p>`;

  /* ---- Admin portfolio ---- */

  SCREENS.admin = () => {
    const scores = db.clients.map((c) => {
      const h = history(c.id);
      return {
        id: c.id, name: c.name, status: c.status,
        score: h.length ? h[0].score : null,
        trend: h.length > 1 ? h[0].score - h[1].score : null,
        trail: h.slice(0, 6).reverse().map((x) => x.score),
      };
    }).sort((a, b) => (a.score == null) - (b.score == null) || a.score - b.score);

    const openTasks = db.tasks.filter((t) => t.status === "OPEN").sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const gaps = clusterGaps();
    const pipe = pipelineCounts();

    return `
    <div class="page-head">
      <h1 class="display">Portfolio overview</h1>
      <p class="lede">Where to spend delivery time this week, across every client at once.</p>
    </div>
    <div class="grid grid-2">
      ${widget("Health Score grid",
        scores.every((s) => s.score == null) ? emptyWidget() : `<div class="hgrid">
          ${scores.map((s) => `<div class="hgrid-row" data-nav="#/compass">
            <span class="hgrid-name">${esc(s.name)}</span>
            <span class="hgrid-score">${s.score == null ? "—" : s.score}</span>
            <span class="hgrid-trend">${s.trend == null || s.trend === 0 ? '<span style="color:var(--meta)">–</span>' : delta(s.trend)}</span>
            <span>${sparkline(s.trail)}</span>
          </div>`).join("")}
        </div>`,
        "which client needs attention first")}

      ${widget("Escalation queue",
        !openTasks.length ? `<p class="empty">Nothing open — either the corpus is solid, or nobody's asked yet.</p>` : `
        <ul class="stack">
          ${openTasks.slice(0, 5).map((t) => `<li>
            <p class="small" style="font-weight:500">${esc(t.question || t.reason)}</p>
            <p class="meta">${esc(clientName(t.clientId))} · opened ${relative(t.createdAt)}</p>
          </li>`).join("")}
        </ul>
        ${openTasks.length > 5 ? `<button class="btn-quiet mt-12" data-nav="#/gaps">All ${openTasks.length} open escalations</button>` : ""}`,
        "what to triage next")}

      ${widget("Knowledge-gap backlog",
        !gaps.length ? emptyWidget() : `
        <ul class="stack">
          ${gaps.slice(0, 3).map((c) => `<li>
            <p class="small" style="font-weight:500">${esc(c.representativeQuestion)}</p>
            <p class="meta">${c.count} question${c.count === 1 ? "" : "s"} like this · ${esc(c.clientNames.join(", "))}</p>
          </li>`).join("")}
        </ul>
        <button class="btn-quiet mt-12" data-nav="#/gaps">View full backlog (${gaps.length} cluster${gaps.length === 1 ? "" : "s"})</button>`,
        "where to allocate curation time")}

      ${widget("Engagement pipeline", `
        <div class="pipe">
          <div class="pipe-step"><div class="pipe-n">${pipe.discoveriesInProgress}</div><div class="pipe-l">Discoveries<br>in progress</div></div>
          <div class="pipe-step"><div class="pipe-n">${pipe.reportsAwaitingDecision}</div><div class="pipe-l">Awaiting<br>decision</div></div>
          <div class="pipe-step"><div class="pipe-n">${pipe.decidedThisMonth}</div><div class="pipe-l">Decided<br>(30 days)</div></div>
        </div>
        <button class="btn-quiet mt-16" data-nav="#/compass">Compass Discovery</button>`,
        "Compass Discovery → Crossroads → Configuration status")}
    </div>

    <div class="mt-16">${gapNote(
      "The inactivity rule runs when an Admin loads this page, and the Health Score recomputes after a review or a question — not on a schedule. There's no cron or queue infrastructure yet; a production version replaces both trigger points with a real scheduled job.",
      "Known gap"
    )}</div>

    <h2 class="title mt-32">Recent activity</h2>
    <div class="rows mt-12">
      ${db.audit.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5).map((a) => `<div class="row">
        <div class="row-main">
          <p class="row-title small">${esc(a.action.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()))}</p>
          <p class="row-sub">${esc(userById(a.actorId).name)} · ${esc(clientName(a.clientId))}</p>
        </div>
        <div class="row-side meta">${relative(a.createdAt)}</div>
      </div>`).join("")}
    </div>`;
  };

  /* ---- Client Owner ---- */

  SCREENS["client-owner"] = () => {
    const cid = session.clientId;
    const h = history(cid);
    const trail = h.slice(0, 6).reverse().map((x) => x.score);
    const fb = feedbackSummary(cid);
    const trend = h.length > 1 ? h[0].score - h[1].score : null;
    const maxDist = fb.reviewCount ? Math.max(...fb.dist.map((d) => d.c)) : 0;
    const staffUsers = db.users.filter((u) => u.clientId === cid && u.role === "STAFF");
    const activeStaff = new Set(db.messages.filter((m) => m.role === "USER" && m.authorId && staffUsers.some((s) => s.id === m.authorId)).map((m) => m.authorId));

    return `
    <div class="page-head">
      <h1 class="display">${esc(clientName(cid))}</h1>
      <p class="lede">Whether to renew, expand, or raise a concern.</p>
    </div>
    <div class="grid grid-2">
      ${widget("Health Score + trend", !h.length ? emptyWidget() : `
        <div class="inline" style="align-items:baseline">
          <span class="metric-val">${h[0].score}</span><span class="metric-unit">/ 100</span>
          ${trend != null && trend !== 0 ? `<span class="small">${delta(trend)} since last</span>` : ""}
        </div>
        ${trendChart(trail)}
        <p class="meta mt-8">Usefulness 40% · confidence 30% · (1 − escalation rate) 30%. Recomputed on every new review.</p>`,
        "renew, expand, or flag a concern")}

      ${widget("Feedback summary", !fb.reviewCount ? emptyWidget() : `
        <div class="inline" style="gap:22px">
          <span><span class="metric-sm">${fb.avgUsefulness.toFixed(1)}</span><span class="metric-unit">/5</span><br><span class="meta">Usefulness</span></span>
          <span><span class="metric-sm">${fb.avgConfidence.toFixed(1)}</span><span class="metric-unit">/5</span><br><span class="meta">Confidence</span></span>
          <span><span class="metric-sm">${fmtMinutes(fb.totalTimeSavedMinutes)}</span><br><span class="meta">Time saved</span></span>
        </div>
        <div class="bars mt-16">
          ${fb.dist.slice().reverse().map((d) => `<div class="bar-row">
            <span class="meta">${d.n} star${d.n === 1 ? "" : "s"}</span>
            <span class="bar-track"><span class="bar-fill ${d.n < 4 ? "is-soft" : ""}" style="width:${maxDist ? (d.c / maxDist) * 100 : 0}%"></span></span>
            <span class="bar-num">${d.c}</span>
          </div>`).join("")}
        </div>
        <p class="meta mt-8">${fb.reviewCount} response${fb.reviewCount === 1 ? "" : "s"}</p>`,
        "whether Staff actually trust the agent")}

      ${widget("Recent comments", !fb.reviewCount || !fb.recentComments.length ? `<p class="empty">No written comments yet.</p>` : `
        <ul class="stack">
          ${fb.recentComments.map((c) => `<li>
            <p class="small" style="color:var(--ink)">“${esc(c.comment)}”</p>
            <p class="meta mt-4">${esc(userById(c.submittedById).name)} · ${relative(c.createdAt)}</p>
          </li>`).join("")}
        </ul>`,
        "whether to change how the agent answers")}

      ${widget("Staff adoption", `
        <div class="inline" style="align-items:baseline">
          <span class="metric-val">${activeStaff.size}</span>
          <span class="metric-unit">of ${staffUsers.length} staff seats active</span>
        </div>
        <div class="bars mt-12">
          <div class="bar-row"><span class="meta">Asked</span>
            <span class="bar-track"><span class="bar-fill" style="width:${(activeStaff.size / Math.max(1, staffUsers.length)) * 100}%"></span></span>
            <span class="bar-num">${Math.round((activeStaff.size / Math.max(1, staffUsers.length)) * 100)}%</span></div>
        </div>
        ${gapNote("Adoption here counts seats that have asked at least once. The M4 spec wants a rate over a rolling window with a reminder-campaign trigger.", "Not built")}`,
        "whether to run a reminder campaign")}
    </div>`;
  };

  /* ---- Staff ---- */

  SCREENS.staff = () => {
    const qa = qaForUser(session.id, 6);
    const myRevs = db.reviews.filter((r) => r.submittedById === session.id);
    const mins = myRevs.reduce((s, r) => s + (r.timeSavedMinutes || 0), 0);
    return `
    <div class="page-head">
      <h1 class="display">Your activity</h1>
      <p class="lede">Whether to trust the tool again next time.</p>
    </div>
    <div class="grid grid-2">
      ${widget("Time saved — your estimate", !myRevs.length ? emptyWidget() : `
        <div class="inline" style="align-items:baseline">
          <span class="metric-val">${mins}</span><span class="metric-unit">minutes</span>
        </div>
        <p class="meta mt-4">Across ${myRevs.length} answer${myRevs.length === 1 ? "" : "s"} you rated. Your own numbers, not an average of anyone else's.</p>`,
        "your own sense of whether this is helping")}

      ${widget("Questions you asked", `
        <div class="inline" style="align-items:baseline">
          <span class="metric-val">${qaForUser(session.id).length}</span><span class="metric-unit">in total</span>
        </div>
        <p class="meta mt-4">${qaForUser(session.id).filter((q) => q.log && q.log.confidence < CONFIDENCE_THRESHOLD).length} were escalated to a human rather than guessed at.</p>
        <button class="btn btn-sm mt-16" data-nav="#/ask">Ask something</button>`,
        "whether to ask again or escalate manually")}
    </div>

    <h2 class="title mt-32">Recent questions &amp; answers</h2>
    ${!qa.length ? `<p class="empty mt-12">Nothing yet — <button class="btn-quiet" data-nav="#/ask">ask the Routing Agent</button> something.</p>` : `
    <div class="rows mt-12">
      ${qa.map((h) => `<div class="row">
        <div class="row-main">
          <p class="row-title small">${esc(h.question)}</p>
          <p class="small mt-4" style="color:var(--muted)">${esc(h.answer ? h.answer.content : "No answer recorded.")}</p>
          <div class="inline mt-8">
            ${h.citedEntry ? `<button class="cite" data-nav="#/kb/${h.citedEntry.id}">${esc(h.citedEntry.title)}</button>` : `<span class="pill pill-warn">Escalated</span>`}
            ${h.log ? `<span class="meta">Confidence ${Math.round(h.log.confidence * 100)}%</span>` : ""}
            ${h.reviewed ? `<span class="pill pill-pos">Rated</span>` : `<span class="pill">Not rated</span>`}
          </div>
        </div>
        <div class="row-side meta">${relative(h.createdAt)}</div>
      </div>`).join("")}
    </div>`}`;
  };

  /* ---- Executive ---- */

  SCREENS.executive = () => {
    const cid = session.clientId;
    const rs = db.reports.filter((r) => r.clientId === cid).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const rep = rs[0];
    if (!rep) return `<div class="page-head"><h1 class="display">Executive summary</h1><p class="lede">Fund, hold, or cut.</p></div>
      <div class="card card-pad"><p class="empty">No report generated for this client yet.</p></div>`;
    const d = rep.healthScoreCurrent - rep.healthScoreBaseline;
    const escRate = rep.workflowRunCount ? Math.round((rep.escalationCount / rep.workflowRunCount) * 100) : null;
    return `
    <div class="page-head">
      <h1 class="display">Executive summary</h1>
      <p class="lede">Fund, hold, or cut. One periodic digest, measured against the baseline agreed before any work started.</p>
    </div>

    <div class="card card-pad">
      <span class="label">Health Score — baseline vs. current</span>
      <div class="inline mt-12" style="align-items:baseline;gap:14px">
        <span class="metric-sm" style="color:var(--meta)">${rep.healthScoreBaseline}</span>
        <span style="color:#d6d3d1">→</span>
        <span class="metric-val">${rep.healthScoreCurrent}</span>
        <span class="title ${d >= 0 ? "pos" : "neg"}">${d >= 0 ? "+" : ""}${d}</span>
      </div>
      <p class="meta mt-8">${fmtDate(rep.periodStart)} – ${fmtDate(rep.periodEnd)}. A result without the number it's measured against isn't evidence, so the baseline is never dropped.</p>
    </div>

    <div class="grid grid-3 mt-16">
      ${widget("Time saved", `<div class="metric-sm">${fmtMinutes(rep.totalTimeSavedMinutes)}</div><p class="meta mt-4">Across ${rep.reviewCount} rated answers</p>`)}
      ${widget("Usefulness", `<div class="metric-sm">${rep.avgUsefulness.toFixed(1)}<span class="metric-unit">/5</span></div><p class="meta mt-4">Staff rating average</p>`)}
      ${widget("Escalation rate", `<div class="metric-sm">${escRate}%</div><p class="meta mt-4">${rep.workflowRunCount} questions asked</p>`)}
    </div>

    <div class="card card-pad mt-16">
      <span class="label">The metric this engagement agreed to be judged against</span>
      ${rep.crossroadsAgreedMetric
        ? `<p class="mt-8">${esc(rep.crossroadsAgreedMetric)}</p>
           <div class="mt-12">${gapNote("Free text agreed at Crossroads, carried along as context. Whether it was actually met is a judgment call for whoever reads this — the platform does not claim to have verified it.", "By design")}</div>`
        : `<p class="empty mt-8">No decided Crossroads Report for this client.</p>`}
      <button class="btn btn-secondary btn-sm mt-16" data-nav="#/reports/${rep.id}">View full report</button>
    </div>`;
  };

  /* ---- Prospective client ---- */

  SCREENS.prospect = () => {
    const disc = db.discoveries.find((d) => d.clientId === session.clientId);
    if (!disc || !disc.crossroads) {
      return `<div class="page-head"><h1 class="display">Your Crossroads Report</h1></div>
        <div class="card card-pad"><p class="empty">Your discovery is still in progress. The report unlocks once it's finalized.</p></div>`;
    }
    const top = rankFriction(disc.frictionPoints).slice(0, 3);
    return `
    <div class="page-head">
      <h1 class="display">Your Crossroads Report</h1>
      <p class="lede">${esc(clientName(session.clientId))} — the friction we found, scored on the same rubric we use for every client, and the three paths open to you.</p>
    </div>
    <div class="card card-pad">
      <span class="label">Top friction points</span>
      <ul class="stack mt-12">
        ${top.map((f, i) => `<li>
          <p style="font-weight:500">#${i + 1} — ${esc(f.description)}</p>
          <p class="meta mt-4">Score ${frictionScore(f)} of 125 · currently costs: ${esc(f.currentWorkaroundCost)}</p>
        </li>`).join("")}
      </ul>
    </div>
    <div class="grid grid-3 mt-16">
      ${[
        ["Do nothing", "The cost of inaction, carried forward unchanged."],
        ["Fix it manually", "Process and people, no AI. Sometimes the right answer."],
        ["Fix it with Rozada", "An engagement, judged against a metric you name before we start."],
      ].map(([t, b]) => `<div class="card card-pad">
        <p class="title" style="font-size:14.5px">${t}</p>
        <p class="small mt-4" style="color:var(--muted)">${b}</p>
      </div>`).join("")}
    </div>
    <div class="card card-pad mt-16">
      <span class="label">Status</span>
      <p class="mt-8">This report has been presented. The decision is recorded with your Rozada contact — including, if you choose the third path, the measurable metric this engagement will be judged against.</p>
      <p class="meta mt-8">Presented ${relative(disc.crossroads.createdAt)}.</p>
    </div>
    <div class="mt-16">${gapNote("Prospective Clients have no ongoing dashboard — their success measure is a confident yes or no during discovery, not platform usage. This read-only preview is the whole surface.", "By design")}</div>`;
  };

  /* ---- Ask (Routing Agent) ---- */

  let askResult = null;

  SCREENS.ask = () => {
    const qa = qaForUser(session.id, 8);
    const published = db.kb.filter((k) => k.clientId === session.clientId && k.status === "PUBLISHED");
    const suggestions = ["Who owns VPN access requests?", "How many signatures does a £12,000 purchase order need?", "How do I report a near miss in the yard?"];
    return `
    <div class="page-head">
      <h1 class="display">Ask</h1>
      <p class="lede">The Routing Agent — who owns this, and why. It answers from your organisation's published Knowledge Base with a citation, or tells you it isn't sure and opens a task for a human.</p>
    </div>

    <form id="ask-form" class="inline" style="gap:8px;flex-wrap:nowrap">
      <input class="input" id="ask-input" name="question" autocomplete="off" required
        placeholder="e.g. Who owns VPN access requests?" aria-label="Your question">
      <button class="btn" type="submit" id="ask-btn">Ask</button>
    </form>
    <div class="inline mt-8">
      <span class="meta">Try:</span>
      ${suggestions.map((s) => `<button class="screen-chip" data-suggest="${esc(s)}">${esc(s)}</button>`).join("")}
    </div>
    <p class="meta mt-8">${published.length} published entr${published.length === 1 ? "y" : "ies"} in scope for ${esc(clientName(session.clientId))}. Answers below the ${CONFIDENCE_THRESHOLD} confidence threshold escalate instead of guessing.</p>

    <div id="ask-out" class="mt-16"></div>

    <div class="mt-16">${gapNote(
      "In the real app this call goes through a provider-agnostic LLM interface. The live model call is unverified end-to-end — the OpenAI key in use has no funded quota, so the failure path is proven and the happy path isn't. This prototype substitutes deterministic keyword-overlap retrieval so the loop is demonstrable either way.",
      "Known gap"
    )}</div>

    ${qa.length ? `
      <h2 class="title mt-32">Your recent questions</h2>
      <div class="rows mt-12">
        ${qa.map((h) => `<div class="row">
          <div class="row-main">
            <p class="row-title small">${esc(h.question)}</p>
            <p class="small mt-4" style="color:var(--muted)">${esc(h.answer ? h.answer.content : "No answer recorded.")}</p>
            <div class="inline mt-8">
              ${h.citedEntry ? `<button class="cite" data-nav="#/kb/${h.citedEntry.id}">${esc(h.citedEntry.title)}</button>` : `<span class="pill pill-warn">Escalated to a human</span>`}
              ${h.log ? `<span class="meta">Confidence ${Math.round(h.log.confidence * 100)}%</span>` : ""}
            </div>
          </div>
          <div class="row-side meta">${relative(h.createdAt)}</div>
        </div>`).join("")}
      </div>` : ""}`;
  };

  function renderAnswer(res, messageId) {
    const out = $("#ask-out");
    if (!out) return;
    out.innerHTML = `<div class="answer">
      <div class="answer-q">${esc(res.question)}</div>
      <div class="answer-body">
        <p class="answer-text">${esc(res.answer)}</p>
        <div class="answer-foot">
          ${res.citedEntry
            ? `<button class="cite" data-nav="#/kb/${res.citedEntry.id}">Source: ${esc(res.citedEntry.title)}</button>`
            : `<span class="pill pill-warn">Flagged for review — task opened</span>`}
          <span class="meta">Confidence ${Math.round(res.confidence * 100)}%</span>
          <span class="meta">${esc(res.corpusNote)}</span>
        </div>
        <details class="trace">
          <summary>Agent trace</summary>
          <div class="trace-body">
<span class="trace-k">agent</span>        <span class="trace-v">routing-agent</span>
<span class="trace-k">model</span>        <span class="trace-v">keyword-overlap (prototype stand-in)</span>
<span class="trace-k">corpus</span>       <span class="trace-v">${esc(res.corpusNote)}</span>
<span class="trace-k">confidence</span>   <span class="trace-v">${res.confidence.toFixed(2)}</span>
<span class="trace-k">threshold</span>    <span class="trace-v">${CONFIDENCE_THRESHOLD}</span>
<span class="trace-k">citedEntry</span>   <span class="trace-v">${res.citedEntry ? esc(res.citedEntry.id) : "null"}</span>
<span class="trace-k">escalated</span>    <span class="trace-v">${res.escalated}</span>${res.reason ? `
<span class="trace-k">reason</span>       <span class="trace-v">${esc(res.reason)}</span>` : ""}
          </div>
        </details>
        <div id="review-slot">${reviewFormHTML(messageId)}</div>
      </div>
    </div>`;
  }

  function reviewFormHTML(messageId) {
    return `<form class="review-form" data-message="${messageId}" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line-soft)">
      <span class="label">Rate this answer</span>
      <div class="mt-12">
        <span class="field-label">Useful?</span>
        <div class="scale">
          <span class="scale-end">Not at all</span>
          <span class="scale-opts">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="scale-opt" data-scale="usefulness" data-val="${n}" aria-pressed="false">${n}</button>`).join("")}</span>
          <span class="scale-end">Very</span>
        </div>
      </div>
      <div class="mt-12">
        <span class="field-label">Confident this is right?</span>
        <div class="scale">
          <span class="scale-end">Not sure</span>
          <span class="scale-opts">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="scale-opt" data-scale="confidence" data-val="${n}" aria-pressed="false">${n}</button>`).join("")}</span>
          <span class="scale-end">Certain</span>
        </div>
      </div>
      <label class="field mt-12">
        <span class="field-label">Minutes saved <span style="font-weight:400;color:var(--meta)">(optional)</span></span>
        <input class="input" name="timeSavedMinutes" type="number" min="0" style="max-width:120px" placeholder="e.g. 20">
      </label>
      <label class="field">
        <span class="field-label">Anything else? <span style="font-weight:400;color:var(--meta)">(optional)</span></span>
        <textarea class="textarea" name="comment" rows="2" placeholder="What would have made this better?"></textarea>
      </label>
      <div class="review-error"></div>
      <button class="btn" type="submit">Submit feedback</button>
    </form>`;
  }

  function runAsk(question) {
    const out = $("#ask-out");
    const btn = $("#ask-btn");
    if (!out) return;
    btn.disabled = true;
    btn.textContent = "Asking…";

    const steps = [
      `Retrieving from ${esc(clientName(session.clientId))}'s Knowledge Base`,
      "Ranking published entries by overlap",
      "Checking confidence against the escalation threshold",
    ];
    out.innerHTML = `<div class="card card-pad"><div class="thinking">
      ${steps.map((s, i) => `<div class="think-step" data-i="${i}" style="animation-delay:${i * 260}ms">
        <span class="think-tick"></span><span>${s}</span></div>`).join("")}
    </div></div>`;

    steps.forEach((_, i) =>
      setTimeout(() => {
        const el = out.querySelector(`.think-step[data-i="${i}"]`);
        if (el) el.classList.add("is-done");
      }, 300 + i * 260)
    );

    setTimeout(() => {
      const res = routeQuestion(question, session.clientId);
      const at = new Date().toISOString();
      const runId = uid("wr");
      db.runs.push({ id: runId, clientId: session.clientId, type: "ROUTING_QUERY", status: "COMPLETED", startedAt: at, completedAt: at });
      db.messages.push({ id: uid("msg"), workflowRunId: runId, role: "USER", content: question, authorId: session.id, citedEntryId: null, createdAt: at });
      const aId = uid("msg");
      db.messages.push({ id: aId, workflowRunId: runId, role: "AGENT", content: res.answer, authorId: null, citedEntryId: res.citedEntry ? res.citedEntry.id : null, createdAt: at });
      db.aiLogs.push({
        id: uid("ai"), workflowRunId: runId, agent: "routing-agent", input: question, output: res.answer,
        confidence: res.confidence, citedEntryId: res.citedEntry ? res.citedEntry.id : null,
        model: "keyword-overlap (prototype stand-in)", createdAt: at,
      });
      if (res.escalated) {
        db.tasks.push({
          id: uid("t"), clientId: session.clientId, workflowRunId: runId,
          reason: res.reason, question, status: "OPEN", assignedToId: null, createdAt: at, resolvedAt: null,
        });
        recomputeHealthScore(session.clientId);
        toast("Escalated — a task is now in the Admin queue");
      }
      askResult = { ...res, question, messageId: aId };
      btn.disabled = false;
      btn.textContent = "Ask";
      renderAnswer(askResult, aId);
      paintChrome();
    }, 300 + steps.length * 260 + 220);
  }

  /* ---- Knowledge Base ---- */

  SCREENS.kb = () => {
    const canManage = session.role === "ADMIN" || session.role === "CLIENT_OWNER";
    const list = db.kb
      .filter((k) => (session.clientId ? k.clientId === session.clientId : true))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    return `
    <div class="page-head between">
      <div>
        <h1 class="display">Knowledge Base</h1>
        <p class="lede">What the Routing Agent retrieves from. Only <b>Published</b> entries are ever cited.</p>
      </div>
      ${canManage ? `<button class="btn" data-nav="#/kb/new">New entry</button>` : ""}
    </div>
    ${!list.length ? `<div class="card card-pad"><p class="empty">No entries yet.</p></div>` : `
    <div class="rows">
      ${list.map((k) => `<div class="row row-link" data-nav="#/kb/${k.id}">
        <div class="row-main">
          <p class="row-title">${esc(k.title)}</p>
          <p class="row-sub">${esc(clientName(k.clientId))} · updated ${relative(k.updatedAt)}</p>
        </div>
        <div class="row-side"><span class="pill ${STATUS_PILL[k.status]}">${k.status[0] + k.status.slice(1).toLowerCase()}</span></div>
      </div>`).join("")}
    </div>`}
    ${!canManage ? `<p class="meta mt-16">Staff and Executive are read-only by design — the Knowledge Base owner is the Client Owner or Rozada Admin.</p>` : ""}`;
  };

  SCREENS.kbDetail = (id) => {
    const k = db.kb.find((x) => x.id === id);
    if (!k) return `<p class="empty">Entry not found.</p>`;
    const canManage = session.role === "ADMIN" || session.role === "CLIENT_OWNER";
    const cites = db.messages.filter((m) => m.citedEntryId === k.id).length;
    return `
    <div class="page-head between">
      <div>
        <h1 class="display">${esc(k.title)}</h1>
        <p class="lede small">${esc(clientName(k.clientId))} · created by ${esc(userById(k.createdById).name)} · updated ${relative(k.updatedAt)}</p>
      </div>
      <span class="pill ${STATUS_PILL[k.status]}">${k.status[0] + k.status.slice(1).toLowerCase()}</span>
    </div>
    <div class="card card-pad">
      <p style="line-height:1.7;max-width:70ch">${esc(k.content)}</p>
    </div>
    <div class="grid grid-2 mt-16">
      ${widget("Times cited", `<div class="metric-sm">${cites}</div><p class="meta mt-4">In answers given to Staff</p>`)}
      ${widget("Retrieval status", k.status === "PUBLISHED"
        ? `<p class="small"><span class="pill pill-pos">In scope</span></p><p class="meta mt-8">The Routing Agent can cite this entry.</p>`
        : `<p class="small"><span class="pill pill-warn">Out of scope</span></p><p class="meta mt-8">${k.status === "DRAFT" ? "Drafts are never cited — publish it first." : "Stale entries are excluded from retrieval."}</p>`)}
    </div>
    ${canManage ? `<div class="inline mt-24">
      <button class="btn btn-secondary" data-nav="#/kb/${k.id}/edit">Edit entry</button>
      ${k.status !== "PUBLISHED" ? `<button class="btn btn-accent" data-act="publish" data-id="${k.id}">Publish</button>` : `<button class="btn-quiet" data-act="unpublish" data-id="${k.id}">Move back to draft</button>`}
    </div>` : ""}`;
  };

  SCREENS.kbEdit = (id) => {
    const k = id ? db.kb.find((x) => x.id === id) : null;
    return `
    <div class="page-head">
      <h1 class="display">${k ? "Edit entry" : "New Knowledge Base entry"}</h1>
      <p class="lede">Write it the way someone would ask about it. The agent retrieves on the words in here.</p>
    </div>
    <form class="card card-pad" id="kb-form" data-id="${k ? k.id : ""}">
      <label class="field">
        <span class="field-label">Title</span>
        <input class="input" name="title" required value="${k ? esc(k.title) : ""}" placeholder="e.g. VPN access requests">
      </label>
      <label class="field">
        <span class="field-label">Content</span>
        <span class="field-hint">Who owns it, what the route is, what the thresholds are, and what the SLA is.</span>
        <textarea class="textarea" name="content" rows="9" required placeholder="The IT Service Desk owns…">${k ? esc(k.content) : ""}</textarea>
      </label>
      <label class="field">
        <span class="field-label">Status</span>
        <select class="select" name="status" style="max-width:220px">
          ${["DRAFT", "PUBLISHED", "STALE"].map((s) => `<option value="${s}" ${k && k.status === s ? "selected" : ""}>${s[0] + s.slice(1).toLowerCase()}</option>`).join("")}
        </select>
      </label>
      <div class="inline mt-8">
        <button class="btn" type="submit">${k ? "Save changes" : "Create entry"}</button>
        <button class="btn btn-secondary" type="button" data-nav="#/kb">Cancel</button>
        ${k ? `<button class="btn-danger-quiet" type="button" data-act="delete-kb" data-id="${k.id}" style="margin-left:auto">Delete entry</button>` : ""}
      </div>
    </form>`;
  };

  /* ---- Compass Discovery ---- */

  SCREENS.compass = () => `
    <div class="page-head between">
      <div>
        <h1 class="display">Compass Discovery</h1>
        <p class="lede">The same fixed diagnostic every time — so a second Admin gets comparable results, not just their own judgment in a nice form.</p>
      </div>
      <button class="btn" data-nav="#/compass/new">Start discovery</button>
    </div>
    <div class="rows">
      ${db.discoveries.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map((d) => `
      <div class="row row-link" data-nav="#/compass/${d.id}">
        <div class="row-main">
          <p class="row-title">${esc(clientName(d.clientId))}</p>
          <p class="row-sub">${d.frictionPoints.length} friction point${d.frictionPoints.length === 1 ? "" : "s"} ·
            ${d.status === "FINALIZED" ? "Finalized" : "In progress"}${d.crossroads ? ` · Crossroads: ${d.crossroads.status[0] + d.crossroads.status.slice(1).toLowerCase()}` : ""}</p>
        </div>
        <div class="row-side">
          <span class="pill ${STATUS_PILL[(db.clients.find((c) => c.id === d.clientId) || {}).status]}">${(db.clients.find((c) => c.id === d.clientId) || {}).status}</span>
          <p class="meta mt-4">${fmtDate(d.createdAt)}</p>
        </div>
      </div>`).join("")}
    </div>`;

  SCREENS.compassNew = () => `
    <div class="page-head">
      <h1 class="display">Start a Compass Discovery</h1>
      <p class="lede">Pick the client — prospective or existing — you're running the diagnostic on.</p>
    </div>
    <form class="card card-pad" id="discovery-form">
      <label class="field">
        <span class="field-label">Client</span>
        <select class="select" name="clientId" required>
          <option value="">Select a client…</option>
          ${db.clients.map((c) => `<option value="${c.id}">${esc(c.name)} (${c.status})</option>`).join("")}
        </select>
      </label>
      <div class="inline">
        <button class="btn" type="submit">Start</button>
        <button class="btn btn-secondary" type="button" data-nav="#/compass">Cancel</button>
      </div>
    </form>`;

  const INTERVIEW = [
    { key: "ownershipClarityNotes", label: "Ownership clarity", prompt: "Do people know who owns what, today?" },
    { key: "processDocumentationNotes", label: "Process documentation", prompt: "Is the current process written down anywhere, or just known?" },
    { key: "toolingNotes", label: "Tooling", prompt: "What tools are actually used to do this work day to day?" },
    { key: "decisionLatencyNotes", label: "Decision latency", prompt: "How long does it typically take to get an answer or approval?" },
    { key: "repeatRequestVolumeNotes", label: "Repeat request volume", prompt: "How often does this same question or request come up?" },
  ];

  SCREENS.compassDetail = (id) => {
    const d = db.discoveries.find((x) => x.id === id);
    if (!d) return `<p class="empty">Discovery not found.</p>`;
    const final = d.status === "FINALIZED";
    const ranked = rankFriction(d.frictionPoints);
    const answered = INTERVIEW.filter((f) => (d[f.key] || "").trim()).length;

    return `
    <div class="page-head between">
      <div>
        <h1 class="display">${esc(clientName(d.clientId))}</h1>
        <p class="lede small">${final ? "Finalized " + relative(d.finalizedAt) : "In progress"} · ${d.frictionPoints.length} friction point${d.frictionPoints.length === 1 ? "" : "s"} · interview ${answered}/5 answered</p>
      </div>
      ${d.crossroads
        ? `<button class="btn btn-secondary" data-nav="#/compass/${d.id}/crossroads">View Crossroads Report</button>`
        : final ? `<button class="btn" data-act="gen-crossroads" data-id="${d.id}">Generate Crossroads Report</button>` : ""}
    </div>

    <span class="label">The fixed interview</span>
    ${final
      // A locked record reads as a record, not as a form full of dead inputs.
      ? `<div class="card card-pad mt-12">
          ${INTERVIEW.map((f, i) => `<div ${i ? 'class="mt-16"' : ""}>
            <p class="field-label">${f.label}</p>
            <p class="small" style="color:${(d[f.key] || "").trim() ? "var(--ink)" : "var(--meta)"};max-width:72ch">${esc((d[f.key] || "").trim() || "Not answered.")}</p>
          </div>`).join("")}
        </div>`
      : `<form class="card card-pad mt-12" id="notes-form" data-id="${d.id}">
          ${INTERVIEW.map((f) => `<label class="field">
            <span class="field-label">${f.label}</span>
            <span class="field-hint">${f.prompt}</span>
            <textarea class="textarea" name="${f.key}" rows="2">${esc(d[f.key] || "")}</textarea>
          </label>`).join("")}
          <button class="btn btn-secondary" type="submit">Save notes</button>
        </form>`}

    <div class="between mt-32">
      <span class="label">Friction Inventory — ranked by Impact × Frequency × Fixability</span>
      <span class="meta">Max score 125. Relative, not a percentage.</span>
    </div>
    ${ranked.length ? `<div class="rows mt-12">
      ${ranked.map((f, i) => `<div class="row">
        <div class="row-main">
          <p class="row-title">#${i + 1} — ${esc(f.description)}</p>
          <p class="row-sub">Impact ${f.impact} × frequency ${f.frequency} × fixability ${f.fixabilityWithAI}${f.reportedBy ? ` · reported by ${esc(f.reportedBy)}` : ""}${f.currentWorkaroundCost ? ` · currently costs: ${esc(f.currentWorkaroundCost)}` : ""}</p>
        </div>
        <div class="row-side">
          <div class="metric-sm">${frictionScore(f)}</div>
          ${!final ? `<button class="btn-danger-quiet mt-4" data-act="del-friction" data-d="${d.id}" data-f="${f.id}">Remove</button>` : ""}
        </div>
      </div>`).join("")}
    </div>` : `<div class="card card-pad mt-12"><p class="empty">No friction points recorded yet.</p></div>`}

    ${!final ? `
    <form class="card card-pad mt-16" id="friction-form" data-id="${d.id}">
      <span class="label">Add a friction point</span>
      <label class="field mt-12">
        <span class="field-label">What's the friction?</span>
        <input class="input" name="description" required placeholder="e.g. Approvals stall waiting on an unnamed owner">
      </label>
      <div class="grid grid-2">
        <label class="field"><span class="field-label">Reported by</span>
          <input class="input" name="reportedBy" placeholder="e.g. Operations Manager"></label>
        <label class="field"><span class="field-label">What the workaround costs today</span>
          <input class="input" name="currentWorkaroundCost" placeholder="e.g. 2–4 days per client"></label>
      </div>
      <div class="mt-8">
        ${[["impact", "Impact"], ["frequency", "Frequency"], ["fixabilityWithAI", "Fixability with AI"]].map(([n, l]) => `
        <div class="slider-row">
          <span>${l}</span>
          <input type="range" name="${n}" min="1" max="5" value="3" data-slider>
          <span class="slider-val" data-val-for="${n}">3</span>
        </div>`).join("")}
      </div>
      <div class="between mt-12">
        <span class="meta">Score preview: <b class="accent" id="score-preview">27</b> / 125</span>
        <button class="btn" type="submit">Add to inventory</button>
      </div>
    </form>

    <form class="mt-24" id="finalize-form" data-id="${d.id}">
      <button class="btn" type="submit" ${!d.frictionPoints.length ? "disabled" : ""}>Finalize discovery</button>
      ${!d.frictionPoints.length ? `<p class="meta mt-8">Add at least one friction point first.</p>` : `<p class="meta mt-8">Finalizing locks the interview and inventory, and unlocks the Crossroads Report.</p>`}
    </form>` : ""}`;
  };

  SCREENS.crossroads = (id) => {
    const d = db.discoveries.find((x) => x.id === id);
    if (!d || !d.crossroads) return `<p class="empty">No Crossroads Report for this discovery.</p>`;
    const r = d.crossroads;
    const top = rankFriction(d.frictionPoints).slice(0, 3);
    const decided = r.status === "DECIDED";
    const DEC = { DO_NOTHING: "Do nothing", FIX_MANUALLY: "Fix it manually", FIX_WITH_ROZADA: "Fix it with Rozada", UNDECIDED: "Undecided" };

    return `
    <div class="page-head">
      <h1 class="display">Crossroads Report</h1>
      <p class="lede">${esc(clientName(d.clientId))} — the Friction Inventory turned into a decision. One of three paths, and if it's the third, a metric named before any work starts.</p>
    </div>

    <span class="label">Top friction points</span>
    <div class="stack mt-12">
      ${top.map((f, i) => `<div class="card card-pad" ${r.chosenFrictionPointId === f.id ? 'style="border-color:var(--accent-line);background:var(--accent-wash)"' : ""}>
        <div class="between">
          <p style="font-weight:500">#${i + 1} — ${esc(f.description)}</p>
          <span class="metric-sm">${frictionScore(f)}</span>
        </div>
        <p class="meta mt-4">${f.currentWorkaroundCost ? `Currently costs: ${esc(f.currentWorkaroundCost)}` : "No workaround cost recorded"}${r.chosenFrictionPointId === f.id ? " · <b>chosen</b>" : ""}</p>
      </div>`).join("")}
    </div>

    ${decided ? `
    <div class="card card-pad mt-24">
      <span class="label">Decision recorded</span>
      <p class="display mt-8" style="font-size:20px">${DEC[r.decision]}</p>
      <p class="small mt-4" style="color:var(--muted)">${esc((d.frictionPoints.find((f) => f.id === r.chosenFrictionPointId) || {}).description || "")}</p>
      ${r.agreedMetric ? `<div class="card card-pad mt-16" style="background:var(--surface-sunk);box-shadow:none">
        <span class="label">Agreed metric</span>
        <p class="mt-4">${esc(r.agreedMetric)}</p>
      </div>` : ""}
      <p class="meta mt-12">Decided ${fmtDate(r.decidedAt)} by ${esc(userById(r.createdById).name)}.</p>
    </div>` : `
    <form class="card card-pad mt-24" id="decision-form" data-d="${d.id}">
      <span class="label">Record the decision</span>
      <label class="field mt-12">
        <span class="field-label">Which friction point is this about?</span>
        <select class="select" name="chosenFrictionPointId" required>
          <option value="">Select…</option>
          ${top.map((f) => `<option value="${f.id}">${esc(f.description)}</option>`).join("")}
        </select>
      </label>
      <div class="field">
        <span class="field-label">The path</span>
        <div class="stack" style="gap:8px">
          ${[["DO_NOTHING", "Do nothing", "Accept the cost of inaction, explicitly."],
             ["FIX_MANUALLY", "Fix it manually", "Process and people. No AI, no engagement."],
             ["FIX_WITH_ROZADA", "Fix it with Rozada", "An engagement — requires a measurable metric below."]].map(([v, t, b]) => `
          <label class="account" style="cursor:pointer">
            <input type="radio" name="decision" value="${v}" required style="accent-color:var(--accent)">
            <div><div class="account-name">${t}</div><div class="account-mail">${b}</div></div>
          </label>`).join("")}
        </div>
      </div>
      <label class="field">
        <span class="field-label">Agreed metric</span>
        <span class="field-hint">Required for "Fix it with Rozada". Name something falsifiable — a number, a baseline, and a window.</span>
        <textarea class="textarea" name="agreedMetric" rows="2" placeholder="e.g. Cut 'who owns this' tickets by 40% in one quarter, against the 1,400/quarter baseline."></textarea>
      </label>
      <div class="decision-error"></div>
      <button class="btn" type="submit">Record decision</button>
    </form>
    <p class="meta mt-12">Choosing "Fix it with Rozada" flips a Prospective Client to Active — the moment a lead becomes an engagement.</p>`}`;
  };

  /* ---- Knowledge gaps ---- */

  SCREENS.gaps = () => {
    const clusters = clusterGaps();
    return `
    <div class="page-head">
      <h1 class="display">Knowledge-gap backlog</h1>
      <p class="lede">Every cluster here is a question the Routing Agent couldn't confidently answer. Add or fix the entry that should have covered it, then mark it resolved — that's the Improve stage, closed by hand.</p>
    </div>
    ${!clusters.length ? `<div class="card card-pad"><p class="empty-strong">Nothing open right now — either the corpus is solid, or nobody's asked anything yet.</p></div>` : `
    <div class="rows">
      ${clusters.map((c) => `<div class="row">
        <div class="row-main">
          <p class="row-title">${esc(c.representativeQuestion)}</p>
          <p class="row-sub">${c.count} question${c.count === 1 ? "" : "s"} like this · ${esc(c.clientNames.join(", "))} · oldest ${relative(c.oldestAt)}</p>
        </div>
        <div class="row-side inline" style="flex-wrap:nowrap">
          ${c.count > 1 ? `<span class="pill pill-accent">×${c.count}</span>` : ""}
          <button class="btn btn-secondary btn-sm" data-act="resolve-cluster" data-ids="${c.taskIds.join(",")}">Mark resolved</button>
        </div>
      </div>`).join("")}
    </div>
    <p class="meta mt-16">Clustered by keyword overlap — deliberately no embeddings or model dependency, so the backlog still works when the model call is degraded.</p>`}`;
  };

  /* ---- Notifications ---- */

  SCREENS.notifications = () => {
    const list = myNotifications();
    const unread = list.filter((n) => !n.readAt).length;
    const TYPE = { HEALTH_SCORE_DROP: "Health Score drop", CLIENT_INACTIVE: "Client inactive" };
    return `
    <div class="page-head between">
      <div>
        <h1 class="display">Notifications</h1>
        <p class="lede">Business rules that fired. Both have an anti-spam cooldown, so a bad week doesn't become a hundred alerts.</p>
      </div>
      ${unread ? `<button class="btn btn-secondary" data-act="read-all">Mark all read</button>` : ""}
    </div>
    ${!list.length ? `<div class="card card-pad"><p class="empty-strong">Nothing yet.</p></div>` : `
    <div class="rows">
      ${list.map((n) => `<div class="row" ${!n.readAt ? 'style="background:var(--accent-wash)"' : ""}>
        <div class="row-main">
          <p class="label">${TYPE[n.type] || n.type}${n.clientId ? ` · ${esc(clientName(n.clientId))}` : ""}</p>
          <p class="mt-4 small">${esc(n.message)}</p>
          <p class="meta mt-4">${fmtDateTime(n.createdAt)}</p>
        </div>
        ${!n.readAt ? `<div class="row-side"><button class="btn-quiet" data-act="read-one" data-id="${n.id}">Mark read</button></div>` : ""}
      </div>`).join("")}
    </div>`}
    <div class="mt-16">${gapNote("In-app only — there's no email or push channel, so <em>triggered</em> and <em>delivered</em> are the same state. A real deployment adds a channel and splits them.", "Known gap")}</div>`;
  };

  /* ---- Reports ---- */

  SCREENS.reports = () => {
    const isAdmin = session.role === "ADMIN";
    const list = db.reports
      .filter((r) => (isAdmin ? true : r.clientId === session.clientId))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return `
    <div class="page-head between">
      <div>
        <h1 class="display">Reports</h1>
        <p class="lede">A snapshot, not a live view — numbers are captured at generation time and never recomputed, so a report stays accurate to what was true when it was made.</p>
      </div>
      ${isAdmin ? `<button class="btn" data-nav="#/reports/new">Generate report</button>` : ""}
    </div>
    ${!list.length ? `<div class="card card-pad"><p class="empty-strong">None generated yet.</p></div>` : `
    <div class="rows">
      ${list.map((r) => {
        const d = r.healthScoreCurrent - r.healthScoreBaseline;
        return `<div class="row row-link" data-nav="#/reports/${r.id}">
          <div class="row-main">
            <p class="row-title">${esc(clientName(r.clientId))}</p>
            <p class="row-sub">${fmtDate(r.periodStart)} – ${fmtDate(r.periodEnd)} · ${r.reviewCount} response${r.reviewCount === 1 ? "" : "s"}</p>
          </div>
          <div class="row-side">
            <span class="small"><span style="color:var(--meta)">${r.healthScoreBaseline}</span> → <b>${r.healthScoreCurrent}</b> ${delta(d)}</span>
            <p class="meta mt-4">${r.status === "ARCHIVED" ? "Archived · " : ""}${fmtDate(r.createdAt)}</p>
          </div>
        </div>`;
      }).join("")}
    </div>`}`;
  };

  SCREENS.reportNew = () => `
    <div class="page-head">
      <h1 class="display">Generate a report</h1>
      <p class="lede">Snapshots this client's Health Score baseline vs. current, feedback averages, and the metric agreed at Crossroads — as of right now.</p>
    </div>
    <form class="card card-pad" id="report-form">
      <label class="field">
        <span class="field-label">Client</span>
        <select class="select" name="clientId" required>
          <option value="">Select a client…</option>
          ${db.clients.filter((c) => ["ACTIVE", "PAUSED"].includes(c.status)).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}
        </select>
      </label>
      <div class="inline">
        <button class="btn" type="submit">Generate</button>
        <button class="btn btn-secondary" type="button" data-nav="#/reports">Cancel</button>
      </div>
    </form>`;

  SCREENS.reportDetail = (id) => {
    const r = db.reports.find((x) => x.id === id);
    if (!r) return `<p class="empty">Report not found.</p>`;
    if (!(session.role === "ADMIN" || session.clientId === r.clientId)) {
      return `<div class="card card-pad"><p class="empty-strong">You don't have access to this report.</p></div>`;
    }
    const d = r.healthScoreCurrent - r.healthScoreBaseline;
    const escRate = r.workflowRunCount ? Math.round((r.escalationCount / r.workflowRunCount) * 100) : null;
    return `
    <div class="page-head between">
      <div>
        <h1 class="display">${esc(clientName(r.clientId))}</h1>
        <p class="lede small">${fmtDate(r.periodStart)} – ${fmtDate(r.periodEnd)} · generated by ${esc(userById(r.generatedById).name)} ${relative(r.createdAt)}</p>
      </div>
      <span class="pill ${STATUS_PILL[r.status]}">${r.status[0] + r.status.slice(1).toLowerCase()}</span>
    </div>

    <div class="card card-pad">
      <span class="label">Health Score — baseline vs. current</span>
      <div class="inline mt-12" style="align-items:baseline;gap:14px">
        <span class="metric-sm" style="color:var(--meta)">${r.healthScoreBaseline}</span>
        <span style="color:#d6d3d1">→</span>
        <span class="metric-val">${r.healthScoreCurrent}</span>
        <span class="title ${d >= 0 ? "pos" : "neg"}">${d >= 0 ? "+" : ""}${d}</span>
      </div>
      <p class="meta mt-8">The baseline is always shown alongside the current number — a result without the number it's measured against isn't evidence.</p>
    </div>

    <div class="grid grid-2 mt-16">
      ${widget("Usefulness", `<div class="metric-sm">${r.avgUsefulness.toFixed(1)}<span class="metric-unit">/5</span></div>`)}
      ${widget("Confidence", `<div class="metric-sm">${r.avgConfidence.toFixed(1)}<span class="metric-unit">/5</span></div>`)}
      ${widget("Time saved", `<div class="metric-sm">${fmtMinutes(r.totalTimeSavedMinutes)}</div><p class="meta mt-4">Across ${r.reviewCount} rated answers</p>`)}
      ${widget("Escalation rate", `<div class="metric-sm">${escRate}%</div><p class="meta mt-4">${r.workflowRunCount} questions asked</p>`)}
    </div>

    <div class="card card-pad mt-16">
      <span class="label">Agreed metric (from the Crossroads Report)</span>
      ${r.crossroadsAgreedMetric
        ? `<p class="mt-8">${esc(r.crossroadsAgreedMetric)}</p>
           <div class="mt-12">${gapNote("Not verified automatically. This is free text agreed before the engagement started; confirming it was met is a judgment call for whoever reviews this report, not a claim this page makes.", "By design")}</div>`
        : `<p class="empty mt-8">No decided Crossroads Report found for this client — nothing to reference here yet.</p>`}
    </div>`;
  };

  /* ========================================================
     Router
     ======================================================== */

  function route() {
    const hash = location.hash || "";
    if (!session) { document.body.innerHTML = protoBar() + SCREENS.login(); return; }

    const parts = hash.replace(/^#\//, "").split("/").filter(Boolean);
    const [a, b, c] = parts;
    let body, crumbs = [], narrow = false;

    if (!a) { location.hash = HOME[session.role]; return; }

    const guard = (roles) => roles.includes(session.role);

    if (a === "map") { body = SCREENS.map(); crumbs = [{ t: "Prototype map" }]; }
    else if (a === "admin" && guard(["ADMIN"])) { body = SCREENS.admin(); crumbs = [{ t: "Portfolio" }]; }
    else if (a === "client-owner" && guard(["CLIENT_OWNER"])) { body = SCREENS["client-owner"](); crumbs = [{ t: "Overview" }]; }
    else if (a === "staff" && guard(["STAFF"])) { body = SCREENS.staff(); crumbs = [{ t: "Your activity" }]; }
    else if (a === "executive" && guard(["EXECUTIVE"])) { body = SCREENS.executive(); crumbs = [{ t: "Executive summary" }]; }
    else if (a === "prospect" && guard(["PROSPECTIVE_CLIENT"])) { body = SCREENS.prospect(); crumbs = [{ t: "Crossroads Report" }]; narrow = true; }
    else if (a === "ask" && session.clientId && guard(["STAFF", "CLIENT_OWNER"])) { body = SCREENS.ask(); crumbs = [{ t: "Ask" }]; narrow = true; }
    else if (a === "kb") {
      if (!b) { body = SCREENS.kb(); crumbs = [{ t: "Knowledge Base" }]; }
      else if (b === "new") { body = SCREENS.kbEdit(null); crumbs = [{ t: "Knowledge Base", r: "#/kb" }, { t: "New entry" }]; narrow = true; }
      else if (c === "edit") { body = SCREENS.kbEdit(b); crumbs = [{ t: "Knowledge Base", r: "#/kb" }, { t: "Edit" }]; narrow = true; }
      else { body = SCREENS.kbDetail(b); crumbs = [{ t: "Knowledge Base", r: "#/kb" }, { t: "Entry" }]; narrow = true; }
    }
    else if (a === "compass" && guard(["ADMIN"])) {
      if (!b) { body = SCREENS.compass(); crumbs = [{ t: "Compass Discovery" }]; }
      else if (b === "new") { body = SCREENS.compassNew(); crumbs = [{ t: "Compass Discovery", r: "#/compass" }, { t: "New" }]; narrow = true; }
      else if (c === "crossroads") { body = SCREENS.crossroads(b); crumbs = [{ t: "Compass Discovery", r: "#/compass" }, { t: "Crossroads Report" }]; narrow = true; }
      else { body = SCREENS.compassDetail(b); crumbs = [{ t: "Compass Discovery", r: "#/compass" }, { t: "Discovery" }]; }
    }
    else if (a === "gaps" && guard(["ADMIN"])) { body = SCREENS.gaps(); crumbs = [{ t: "Knowledge gaps" }]; }
    else if (a === "notifications") { body = SCREENS.notifications(); crumbs = [{ t: "Notifications" }]; narrow = true; }
    else if (a === "reports") {
      if (!b) { body = SCREENS.reports(); crumbs = [{ t: "Reports" }]; }
      else if (b === "new" && guard(["ADMIN"])) { body = SCREENS.reportNew(); crumbs = [{ t: "Reports", r: "#/reports" }, { t: "Generate" }]; narrow = true; }
      else { body = SCREENS.reportDetail(b); crumbs = [{ t: "Reports", r: "#/reports" }, { t: "Report" }]; narrow = true; }
    }

    if (!body) {
      body = `<div class="card card-pad">
        <span class="label">403 — role gate</span>
        <h1 class="title mt-8">Not available to ${ROLE_LABEL[session.role]}</h1>
        <p class="lede small">A user cannot reach another role's screen by URL. This is the same check the real app enforces server-side in its data access layer, not just in the navigation.</p>
        <button class="btn mt-16" data-nav="${HOME[session.role]}">Back to your dashboard</button>
      </div>`;
      crumbs = [{ t: "Not available" }];
      narrow = true;
    }

    document.body.innerHTML = protoBar() + shell(crumbs, body, narrow);
    document.body.classList.toggle("hide-gaps", !showGaps);
    if (a === "ask" && askResult) renderAnswer(askResult, askResult.messageId);
    window.scrollTo(0, 0);
  }

  function paintChrome() {
    const bell = $(".bell");
    if (!bell) return;
    const n = unreadCount();
    bell.innerHTML = `Notifications${n ? `<span class="bell-badge">${n}</span>` : ""}`;
    document.querySelectorAll(".nav-item").forEach((el) => {
      const item = (NAV[session.role] || []).find((i) => i.r === el.dataset.nav);
      if (!item || !item.count) return;
      const c = item.count();
      const badge = el.querySelector(".nav-count");
      if (c > 0 && badge) badge.textContent = c;
      else if (c > 0 && !badge) el.insertAdjacentHTML("beforeend", `<span class="nav-count is-alert">${c}</span>`);
      else if (badge) badge.remove();
    });
  }

  function protoBar() {
    const roles = ["ADMIN", "CLIENT_OWNER", "STAFF", "EXECUTIVE", "PROSPECTIVE_CLIENT"];
    return `<div id="proto-bar">
      <span class="pb-mark">Rozada · interactive prototype</span>
      <span class="pb-sep"></span>
      <div class="pb-group">
        <span class="pb-lbl">View as</span>
        <div class="pb-roles" role="group" aria-label="Switch role">
          ${roles.map((r) => `<button class="pb-role" data-role="${r}" aria-pressed="${session && session.role === r}">${ROLE_LABEL[r]}</button>`).join("")}
        </div>
      </div>
      <div class="pb-group pb-spacer">
        ${session ? `<button class="pb-btn" data-nav="#/map">Screen map</button>` : ""}
        <button class="pb-btn" data-act="toggle-gaps" aria-pressed="${showGaps}">Honest gaps ${showGaps ? "on" : "off"}</button>
        <button class="pb-btn" data-act="reset">Reset data</button>
      </div>
    </div>`;
  }

  /* ========================================================
     Toast
     ======================================================== */

  function toast(msg) {
    let host = $("#toast-host");
    if (!host) { host = document.createElement("div"); host.id = "toast-host"; document.documentElement.appendChild(host); }
    const el = document.createElement("div");
    el.className = "toast";
    el.innerHTML = `<b>✓</b> ${esc(msg)}`;
    host.appendChild(el);
    setTimeout(() => { el.classList.add("is-out"); setTimeout(() => el.remove(), 300); }, 3200);
  }

  /* ========================================================
     Events
     ======================================================== */

  document.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-nav]");
    if (nav) { e.preventDefault(); location.hash = nav.dataset.nav; return; }

    const login = e.target.closest("[data-login]");
    if (login) { signIn(login.dataset.login); return; }

    const roleBtn = e.target.closest("[data-role]");
    if (roleBtn) { switchRole(roleBtn.dataset.role); return; }

    const sug = e.target.closest("[data-suggest]");
    if (sug) {
      const input = $("#ask-input");
      if (input) { input.value = sug.dataset.suggest; runAsk(input.value); }
      return;
    }

    const scale = e.target.closest("[data-scale]");
    if (scale) {
      scale.parentElement.querySelectorAll(".scale-opt").forEach((b) => b.setAttribute("aria-pressed", "false"));
      scale.setAttribute("aria-pressed", "true");
      return;
    }

    const act = e.target.closest("[data-act]");
    if (act) { handleAction(act.dataset.act, act); return; }
  });

  document.addEventListener("input", (e) => {
    if (e.target.matches("[data-slider]")) {
      const form = e.target.closest("form");
      const box = form.querySelector(`[data-val-for="${e.target.name}"]`);
      if (box) box.textContent = e.target.value;
      const g = (n) => Number(form.querySelector(`[name="${n}"]`).value);
      const prev = form.querySelector("#score-preview");
      if (prev) prev.textContent = g("impact") * g("frequency") * g("fixabilityWithAI");
    }
  });

  document.addEventListener("submit", (e) => {
    const f = e.target;
    e.preventDefault();

    if (f.id === "ask-form") {
      const q = $("#ask-input").value.trim();
      if (q) runAsk(q);
      return;
    }

    if (f.classList.contains("review-form")) { submitReview(f); return; }
    if (f.id === "kb-form") { saveKb(f); return; }
    if (f.id === "discovery-form") { createDiscovery(f); return; }
    if (f.id === "notes-form") { saveNotes(f); return; }
    if (f.id === "friction-form") { addFriction(f); return; }
    if (f.id === "finalize-form") { finalize(f.dataset.id); return; }
    if (f.id === "decision-form") { recordDecision(f); return; }
    if (f.id === "report-form") { generateReport(f); return; }
  });

  /* ---- Actions ---- */

  function handleAction(act, el) {
    switch (act) {
      case "signout": session = null; askResult = null; location.hash = ""; route(); break;
      case "toggle-gaps": showGaps = !showGaps; route(); break;
      case "reset":
        build(); session = session ? userById(session.id) : null; askResult = null;
        route(); toast("Prototype data reset"); break;
      case "read-one": {
        const n = db.notifications.find((x) => x.id === el.dataset.id);
        if (n) n.readAt = new Date().toISOString();
        route(); break;
      }
      case "read-all":
        myNotifications().forEach((n) => { if (!n.readAt) n.readAt = new Date().toISOString(); });
        route(); break;
      case "resolve-cluster": {
        const ids = el.dataset.ids.split(",");
        ids.forEach((id) => {
          const t = db.tasks.find((x) => x.id === id);
          if (t) { t.status = "RESOLVED"; t.resolvedAt = new Date().toISOString(); }
        });
        toast(`${ids.length} escalation${ids.length === 1 ? "" : "s"} resolved`);
        route(); break;
      }
      case "publish": {
        const k = db.kb.find((x) => x.id === el.dataset.id);
        if (k) { k.status = "PUBLISHED"; k.updatedAt = new Date().toISOString(); }
        toast("Published — the Routing Agent can now cite it");
        route(); break;
      }
      case "unpublish": {
        const k = db.kb.find((x) => x.id === el.dataset.id);
        if (k) { k.status = "DRAFT"; k.updatedAt = new Date().toISOString(); }
        route(); break;
      }
      case "delete-kb":
        db.kb = db.kb.filter((x) => x.id !== el.dataset.id);
        toast("Entry deleted");
        location.hash = "#/kb"; break;
      case "gen-crossroads": {
        const d = db.discoveries.find((x) => x.id === el.dataset.id);
        d.crossroads = {
          id: uid("cr"), compassDiscoveryId: d.id, clientId: d.clientId, createdById: session.id,
          status: "PRESENTED", decision: "UNDECIDED", chosenFrictionPointId: null,
          agreedMetric: null, createdAt: new Date().toISOString(), decidedAt: null,
        };
        toast("Crossroads Report generated");
        location.hash = `#/compass/${d.id}/crossroads`; break;
      }
      case "del-friction": {
        const d = db.discoveries.find((x) => x.id === el.dataset.d);
        d.frictionPoints = d.frictionPoints.filter((f) => f.id !== el.dataset.f);
        route(); break;
      }
    }
  }

  function signIn(userId) {
    session = userById(userId);
    askResult = null;
    location.hash = HOME[session.role];
    route();
  }

  function switchRole(role) {
    const u = db.users.find((x) => x.role === role);
    if (!u) return;
    session = u;
    askResult = null;
    location.hash = HOME[role];
    route();
  }

  function submitReview(form) {
    const get = (n) => { const b = form.querySelector(`[data-scale="${n}"][aria-pressed="true"]`); return b ? Number(b.dataset.val) : null; };
    const usefulness = get("usefulness"), confidence = get("confidence");
    const err = form.querySelector(".review-error");
    if (!usefulness || !confidence) {
      err.innerHTML = `<p class="form-error">Rate both usefulness and confidence before submitting.</p>`;
      return;
    }
    const messageId = form.dataset.message;
    if (db.reviews.some((r) => r.messageId === messageId)) return;
    const mins = form.querySelector('[name="timeSavedMinutes"]').value;
    db.reviews.push({
      id: uid("rev"), messageId, clientId: session.clientId, submittedById: session.id,
      usefulness, confidence,
      timeSavedMinutes: mins === "" ? null : Number(mins),
      comment: form.querySelector('[name="comment"]').value.trim() || null,
      createdAt: new Date().toISOString(),
    });
    recomputeHealthScore(session.clientId);
    form.outerHTML = `<p class="small mt-16" style="padding-top:14px;border-top:1px solid var(--line-soft);color:var(--muted)">Thanks — that helps. It's already in your Client Owner's feedback summary and the Health Score.</p>`;
    toast("Feedback recorded — Health Score recomputed");
    paintChrome();
  }

  function saveKb(form) {
    const fd = new FormData(form);
    const id = form.dataset.id;
    const title = fd.get("title").trim(), content = fd.get("content").trim(), status = fd.get("status");
    if (id) {
      const k = db.kb.find((x) => x.id === id);
      Object.assign(k, { title, content, status, updatedAt: new Date().toISOString() });
      toast("Entry saved");
      location.hash = `#/kb/${id}`;
    } else {
      const k = {
        id: uid("kb"), clientId: session.clientId || "cl_acme", title, content, status,
        createdById: session.id, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      };
      db.kb.push(k);
      toast("Entry created");
      location.hash = `#/kb/${k.id}`;
    }
  }

  function createDiscovery(form) {
    const clientId = new FormData(form).get("clientId");
    const d = {
      id: uid("cd"), clientId, runById: session.id, status: "DRAFT",
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), finalizedAt: null,
      ownershipClarityNotes: "", processDocumentationNotes: "", toolingNotes: "",
      decisionLatencyNotes: "", repeatRequestVolumeNotes: "",
      frictionPoints: [], crossroads: null,
    };
    db.discoveries.push(d);
    toast("Discovery started");
    location.hash = `#/compass/${d.id}`;
  }

  function saveNotes(form) {
    const d = db.discoveries.find((x) => x.id === form.dataset.id);
    const fd = new FormData(form);
    INTERVIEW.forEach((f) => { d[f.key] = (fd.get(f.key) || "").trim(); });
    d.updatedAt = new Date().toISOString();
    toast("Interview notes saved");
    route();
  }

  function addFriction(form) {
    const d = db.discoveries.find((x) => x.id === form.dataset.id);
    const fd = new FormData(form);
    d.frictionPoints.push({
      id: uid("fp"), compassDiscoveryId: d.id,
      description: fd.get("description").trim(),
      reportedBy: (fd.get("reportedBy") || "").trim() || null,
      currentWorkaroundCost: (fd.get("currentWorkaroundCost") || "").trim() || null,
      impact: Number(fd.get("impact")), frequency: Number(fd.get("frequency")),
      fixabilityWithAI: Number(fd.get("fixabilityWithAI")),
      createdAt: new Date().toISOString(),
    });
    toast("Friction point added and ranked");
    route();
  }

  function finalize(id) {
    const d = db.discoveries.find((x) => x.id === id);
    d.status = "FINALIZED";
    d.finalizedAt = new Date().toISOString();
    toast("Discovery finalized — Crossroads Report unlocked");
    route();
  }

  function recordDecision(form) {
    const d = db.discoveries.find((x) => x.id === form.dataset.d);
    const fd = new FormData(form);
    const chosen = fd.get("chosenFrictionPointId");
    const decision = fd.get("decision");
    const metric = (fd.get("agreedMetric") || "").trim();
    const err = form.querySelector(".decision-error");

    if (decision === "FIX_WITH_ROZADA" && !metric) {
      // The M0 falsifiability test, enforced — and the submitted values are
      // echoed back rather than wiped, which is the real bug this app hit.
      err.innerHTML = `<p class="form-error">Choosing “Fix it with Rozada” needs a named, measurable metric. An engagement without one can't be judged.</p>`;
      form.querySelector('[name="chosenFrictionPointId"]').value = chosen;
      const radio = form.querySelector(`[name="decision"][value="${decision}"]`);
      if (radio) radio.checked = true;
      return;
    }

    Object.assign(d.crossroads, {
      status: "DECIDED", decision, chosenFrictionPointId: chosen,
      agreedMetric: metric || null, decidedAt: new Date().toISOString(), createdById: session.id,
    });

    if (decision === "FIX_WITH_ROZADA") {
      const client = db.clients.find((c) => c.id === d.clientId);
      if (client.status === "PROSPECTIVE") {
        client.status = "ACTIVE";
        toast(`${client.name} is now an active engagement`);
      } else toast("Decision recorded");
    } else toast("Decision recorded");

    db.audit.push({
      id: uid("al"), clientId: d.clientId, actorId: session.id,
      action: "CROSSROADS_DECIDED", targetType: "CrossroadsReport", targetId: d.crossroads.id,
      createdAt: new Date().toISOString(),
    });
    route();
  }

  function generateReport(form) {
    const clientId = new FormData(form).get("clientId");
    const h = history(clientId);
    const fb = feedbackSummary(clientId);
    const runs = db.runs.filter((r) => r.clientId === clientId).length;
    const tasks = db.tasks.filter((t) => t.clientId === clientId).length;
    const decided = db.discoveries.find((d) => d.clientId === clientId && d.crossroads && d.crossroads.status === "DECIDED");
    const prior = db.reports.filter((r) => r.clientId === clientId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];

    const rep = {
      id: uid("rep"), clientId, generatedById: session.id, status: "GENERATED",
      periodStart: prior ? prior.periodEnd : S.ago(90), periodEnd: new Date().toISOString(),
      healthScoreBaseline: prior ? prior.healthScoreCurrent : (h.length ? h[h.length - 1].score : null),
      healthScoreCurrent: h.length ? h[0].score : null,
      avgUsefulness: fb.reviewCount ? fb.avgUsefulness : null,
      avgConfidence: fb.reviewCount ? fb.avgConfidence : null,
      totalTimeSavedMinutes: fb.reviewCount ? fb.totalTimeSavedMinutes : 0,
      reviewCount: fb.reviewCount || 0,
      workflowRunCount: runs, escalationCount: tasks,
      crossroadsAgreedMetric: decided ? decided.crossroads.agreedMetric : null,
      createdAt: new Date().toISOString(),
    };
    db.reports.push(rep);
    db.audit.push({
      id: uid("al"), clientId, actorId: session.id, action: "REPORT_GENERATED",
      targetType: "Report", targetId: rep.id, createdAt: new Date().toISOString(),
    });
    toast("Report generated — snapshot frozen");
    location.hash = `#/reports/${rep.id}`;
  }

  /* ========================================================
     Boot
     ======================================================== */

  window.addEventListener("hashchange", route);
  build();
  route();
})();
