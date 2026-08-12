/* ============================================================
   Rozada prototype — seeded demonstration data.

   SYNTHETIC. Every client, person, question and number below is
   invented for this prototype. Nothing here is a real customer,
   a real result, or a benchmark. Replace before showing anything
   externally as fact.

   Shapes mirror prisma/schema.prisma so the prototype and the
   real data model stay legible against each other.
   ============================================================ */

const DAY = 86400000;
const now = new Date("2026-08-13T09:20:00Z").getTime();
const ago = (d) => new Date(now - d * DAY).toISOString();

/* ---------- Clients ---------- */

const clients = [
  { id: "cl_acme", name: "Acme Logistics", status: "ACTIVE", createdAt: ago(210), inactivityDaysTrigger: 30 },
  { id: "cl_north", name: "Northwind Health", status: "ACTIVE", createdAt: ago(120), inactivityDaysTrigger: 30 },
  { id: "cl_vantage", name: "Vantage Partners", status: "PAUSED", createdAt: ago(300), inactivityDaysTrigger: 21 },
  { id: "cl_harbour", name: "Harbour & Finch", status: "PROSPECTIVE", createdAt: ago(24), inactivityDaysTrigger: 30 },
  { id: "cl_meridian", name: "Meridian Foods", status: "PROSPECTIVE", createdAt: ago(9), inactivityDaysTrigger: 30 },
];

/* ---------- Users ---------- */

const users = [
  { id: "u_admin", email: "admin@rozada.dev", name: "Priya Raman", role: "ADMIN", clientId: null },
  { id: "u_owner", email: "owner@acme.dev", name: "Daniel Okafor", role: "CLIENT_OWNER", clientId: "cl_acme" },
  { id: "u_staff", email: "staff@acme.dev", name: "Sam Whitfield", role: "STAFF", clientId: "cl_acme" },
  { id: "u_exec", email: "exec@acme.dev", name: "Inés Delacroix", role: "EXECUTIVE", clientId: "cl_acme" },
  { id: "u_prospect", email: "tomas@harbourfinch.dev", name: "Tomas Berg", role: "PROSPECTIVE_CLIENT", clientId: "cl_harbour" },
  // Additional seats, not sign-in-able in the prototype but real in the data.
  { id: "u_staff2", email: "rosa@acme.dev", name: "Rosa Kelly", role: "STAFF", clientId: "cl_acme" },
  { id: "u_staff3", email: "mo@acme.dev", name: "Mo Haddad", role: "STAFF", clientId: "cl_acme" },
  { id: "u_north_owner", email: "owner@northwind.dev", name: "Grace Lindqvist", role: "CLIENT_OWNER", clientId: "cl_north" },
  { id: "u_north_staff", email: "staff@northwind.dev", name: "Ben Achebe", role: "STAFF", clientId: "cl_north" },
];

/* ---------- Knowledge Base ----------
   Content is deliberately specific: the Routing Agent's retrieval
   only looks credible if the corpus reads like a real ops wiki. */

const knowledgeBase = [
  {
    id: "kb_vpn", clientId: "cl_acme", status: "PUBLISHED",
    title: "VPN access requests",
    content:
      "VPN access is owned by the IT Service Desk, not by line managers. Raise a request in ServiceNow under Access > Remote Access. Your line manager approves first, then IT Security review. Standard SLA is 1 business day; requests raised after 15:00 are picked up the next morning. Contractors need a sponsor named on the request and are granted 90-day access that expires automatically.",
    createdById: "u_owner", updatedAt: ago(12), createdAt: ago(180),
  },
  {
    id: "kb_po", clientId: "cl_acme", status: "PUBLISHED",
    title: "Purchase orders over £5,000",
    content:
      "Any purchase order above £5,000 needs two signatures: the budget holder and Finance Operations. Below £5,000 the budget holder alone is sufficient. POs are raised in Coupa. Finance Ops clear the queue twice daily, at 10:00 and 15:00. Anything above £50,000 also needs Board sign-off and should be flagged to the CFO's office a week ahead.",
    createdById: "u_owner", updatedAt: ago(21), createdAt: ago(174),
  },
  {
    id: "kb_onboard", clientId: "cl_acme", status: "PUBLISHED",
    title: "New starter IT onboarding",
    content:
      "HR triggers onboarding from Workday the moment a contract is signed. IT provisions laptop, email, and core system access against the starter's role profile. Anything outside the role profile is a separate access request. Kit is shipped to the home address for remote starters; allow five working days. Day-one access problems go to the IT Service Desk, not to the hiring manager.",
    createdById: "u_admin", updatedAt: ago(34), createdAt: ago(150),
  },
  {
    id: "kb_refund", clientId: "cl_acme", status: "PUBLISHED",
    title: "Customer refund authorisation",
    content:
      "Customer Service can authorise refunds up to £250 without escalation. Between £250 and £2,000 needs a team leader. Above £2,000 goes to the Commercial Manager and must reference the original consignment number. Goodwill credits are not refunds and follow a separate approval route through Commercial.",
    createdById: "u_owner", updatedAt: ago(8), createdAt: ago(140),
  },
  {
    id: "kb_fleet", clientId: "cl_acme", status: "PUBLISHED",
    title: "Fleet vehicle damage reporting",
    content:
      "Damage must be reported the same day it is discovered, before the vehicle returns to service. Use the Fleet app; photographs of every affected panel are mandatory. The depot supervisor confirms the report. Insurance claims are opened by Fleet Admin, never by the driver. Vehicles with unreported damage found at inspection are pulled from rota until the report is filed.",
    createdById: "u_admin", updatedAt: ago(30), createdAt: ago(120),
  },
  {
    id: "kb_expenses", clientId: "cl_acme", status: "PUBLISHED",
    title: "Expense claims and mileage",
    content:
      "Expenses are submitted in Concur within 30 days of the spend. Receipts are required for everything over £10. Mileage is claimed at the HMRC approved rate for the first 10,000 miles in the tax year. Client entertainment needs the account director named on the claim. Claims older than 90 days are rejected automatically and need a written exception from Finance Ops.",
    createdById: "u_owner", updatedAt: ago(45), createdAt: ago(110),
  },
  {
    id: "kb_timesheet", clientId: "cl_acme", status: "DRAFT",
    title: "Contractor timesheet approvals",
    content:
      "Draft — being confirmed with Finance Ops. Contractors submit weekly by Monday 12:00. The engagement manager approves. Unapproved timesheets roll into the following week's run. Open question: who approves when the engagement manager is on leave for more than five days?",
    createdById: "u_admin", updatedAt: ago(3), createdAt: ago(16),
  },
  {
    id: "kb_temp", clientId: "cl_acme", status: "STALE",
    title: "Warehouse temperature excursions",
    content:
      "Superseded by the 2026 cold-chain policy — kept for reference only. Previously: excursions above 8°C for more than 30 minutes required a quality hold and a note in the consignment record. The current process moved to the QA team's own system in March.",
    createdById: "u_admin", updatedAt: ago(96), createdAt: ago(200),
  },
  {
    id: "kb_n_referral", clientId: "cl_north", status: "PUBLISHED",
    title: "Patient referral triage windows",
    content:
      "Routine referrals are triaged within five working days of receipt. Urgent referrals are triaged same day and must be acknowledged in writing. Two-week-wait referrals bypass the general queue entirely and route straight to the specialty coordinator.",
    createdById: "u_north_owner", updatedAt: ago(18), createdAt: ago(100),
  },
  {
    id: "kb_n_rota", clientId: "cl_north", status: "PUBLISHED",
    title: "Rota change requests",
    content:
      "Swaps between staff of the same grade need only the ward manager's confirmation. Anything crossing grades or affecting night cover goes to the service lead. Requests inside 72 hours of the shift are treated as exceptions and need a reason recorded.",
    createdById: "u_north_owner", updatedAt: ago(40), createdAt: ago(90),
  },
];

/* ---------- Workflow runs, messages, reviews ----------
   Each entry is one question asked of the Routing Agent, the answer
   it gave, and (where the person bothered) the review they left. */

const seedRuns = [
  // Acme — answered confidently
  { c: "cl_acme", u: "u_staff", d: 2, q: "Who owns VPN access requests?", a: "The IT Service Desk owns VPN access requests — not line managers. Raise it in ServiceNow under Access > Remote Access. Your line manager approves first, then IT Security review, with a 1 business day SLA.", cite: "kb_vpn", conf: 0.91, r: { u: 5, c: 5, m: 25, t: "Exactly what I needed. I'd have asked my manager and lost half a day." } },
  { c: "cl_acme", u: "u_staff", d: 3, q: "How many signatures does a £12,000 purchase order need?", a: "Two — the budget holder and Finance Operations. Two signatures are required for anything above £5,000. Board sign-off only kicks in above £50,000, so £12,000 does not need it.", cite: "kb_po", conf: 0.88, r: { u: 5, c: 5, m: 20, t: "Saved me chasing Finance." } },
  { c: "cl_acme", u: "u_staff2", d: 4, q: "Can I refund a customer £900 myself?", a: "Not on your own. Refunds between £250 and £2,000 need a team leader's authorisation. Only refunds up to £250 can be authorised by Customer Service without escalation.", cite: "kb_refund", conf: 0.86, r: { u: 5, c: 4, m: 15, t: null } },
  { c: "cl_acme", u: "u_staff3", d: 5, q: "What's the deadline for submitting expenses?", a: "Within 30 days of the spend, in Concur. Receipts are needed for anything over £10. Claims older than 90 days are auto-rejected and need a written exception from Finance Ops.", cite: "kb_expenses", conf: 0.84, r: { u: 4, c: 4, m: 10, t: null } },
  { c: "cl_acme", u: "u_staff", d: 6, q: "I found damage on a van at the end of my shift, what do I do?", a: "Report it the same day, before the vehicle goes back into service. Use the Fleet app and photograph every affected panel — photos are mandatory. Your depot supervisor confirms the report; Fleet Admin opens any insurance claim, not you.", cite: "kb_fleet", conf: 0.89, r: { u: 5, c: 5, m: 30, t: "Clear. The photo requirement is the bit people miss." } },
  { c: "cl_acme", u: "u_staff2", d: 7, q: "How long until a new starter gets their laptop?", a: "Allow five working days for kit shipped to a home address. Onboarding is triggered from Workday as soon as the contract is signed, and IT provisions against the starter's role profile.", cite: "kb_onboard", conf: 0.79, r: { u: 4, c: 4, m: 15, t: null } },
  { c: "cl_acme", u: "u_staff3", d: 9, q: "Does a contractor need a sponsor for VPN?", a: "Yes. Contractors need a sponsor named on the request, and their access is granted for 90 days and expires automatically.", cite: "kb_vpn", conf: 0.87, r: { u: 5, c: 5, m: 20, t: null } },
  { c: "cl_acme", u: "u_staff", d: 11, q: "What mileage rate do we pay?", a: "The HMRC approved rate for the first 10,000 miles in the tax year. Mileage is claimed through Concur alongside other expenses.", cite: "kb_expenses", conf: 0.81, r: { u: 4, c: 3, m: 10, t: "Right, though I wanted the actual pence figure." } },
  { c: "cl_acme", u: "u_staff2", d: 13, q: "Who signs off a goodwill credit?", a: "Goodwill credits are not refunds and follow a separate approval route through Commercial. The refund thresholds do not apply to them.", cite: "kb_refund", conf: 0.72, r: { u: 4, c: 3, m: 12, t: "Half an answer — it tells me it's different but not who signs." } },
  { c: "cl_acme", u: "u_staff3", d: 15, q: "When do Finance Ops clear the PO queue?", a: "Twice daily, at 10:00 and 15:00. POs are raised in Coupa.", cite: "kb_po", conf: 0.85, r: { u: 5, c: 5, m: 18, t: null } },
  { c: "cl_acme", u: "u_staff", d: 18, q: "Do I need approval to buy a £400 monitor?", a: "No second signature. Below £5,000 the budget holder alone is sufficient — raise the PO in Coupa as normal.", cite: "kb_po", conf: 0.83, r: { u: 5, c: 4, m: 14, t: null } },
  { c: "cl_acme", u: "u_staff2", d: 20, q: "How do I report a near miss in the yard?", a: null, cite: null, conf: 0.29, esc: "No published Knowledge Base entry covers yard incident or near-miss reporting.", r: null },
  { c: "cl_acme", u: "u_staff", d: 22, q: "What's the process for a near miss at the depot?", a: null, cite: null, conf: 0.26, esc: "No published Knowledge Base entry covers depot near-miss reporting.", r: null },
  { c: "cl_acme", u: "u_staff3", d: 24, q: "Who do I tell about a near miss involving a forklift?", a: null, cite: null, conf: 0.24, esc: "No published Knowledge Base entry covers near-miss or forklift incident reporting.", r: null },
  { c: "cl_acme", u: "u_staff2", d: 26, q: "How much annual leave can I carry over?", a: null, cite: null, conf: 0.18, esc: "No published Knowledge Base entry covers annual leave or carry-over policy.", r: null },
  { c: "cl_acme", u: "u_staff", d: 28, q: "Can I carry over unused holiday into next year?", a: null, cite: null, conf: 0.21, esc: "No published Knowledge Base entry covers holiday carry-over.", r: null },
  { c: "cl_acme", u: "u_staff3", d: 31, q: "Who approves a contractor timesheet if the manager is on leave?", a: null, cite: null, conf: 0.38, esc: "The only matching entry is in DRAFT status and explicitly flags this as an open question.", r: null },

  // Northwind — a rougher picture, which is what pulls its Health Score down
  { c: "cl_north", u: "u_north_staff", d: 3, q: "How fast do urgent referrals need triaging?", a: "Same day, and they must be acknowledged in writing. Routine referrals get five working days.", cite: "kb_n_referral", conf: 0.83, r: { u: 5, c: 5, m: 15, t: null } },
  { c: "cl_north", u: "u_north_staff", d: 5, q: "Can I swap a shift with someone on a different grade?", a: "Not on the ward manager's confirmation alone — anything crossing grades goes to the service lead.", cite: "kb_n_rota", conf: 0.78, r: { u: 4, c: 4, m: 10, t: null } },
  { c: "cl_north", u: "u_north_staff", d: 8, q: "What's the escalation route for a missed two-week-wait?", a: null, cite: null, conf: 0.31, esc: "No published entry covers breach escalation for two-week-wait referrals.", r: { u: 2, c: 2, m: 0, t: "Told me it couldn't answer. At least it didn't invent one." } },
  { c: "cl_north", u: "u_north_staff", d: 10, q: "Who covers the bleep out of hours?", a: null, cite: null, conf: 0.22, esc: "No published entry covers out-of-hours bleep cover.", r: { u: 2, c: 2, m: 0, t: null } },
  { c: "cl_north", u: "u_north_staff", d: 12, q: "How do I record a rota exception inside 72 hours?", a: "Requests inside 72 hours of the shift are treated as exceptions and need a reason recorded.", cite: "kb_n_rota", conf: 0.69, r: { u: 3, c: 3, m: 5, t: "Repeats the policy without telling me where to record it." } },
  { c: "cl_north", u: "u_north_staff", d: 15, q: "Where do I log annual leave?", a: null, cite: null, conf: 0.19, esc: "No published entry covers annual leave recording.", r: { u: 2, c: 1, m: 0, t: "Third time I've asked something it can't answer." } },
  { c: "cl_north", u: "u_north_staff", d: 17, q: "What's the process for a safeguarding concern?", a: null, cite: null, conf: 0.2, esc: "No published entry covers safeguarding.", r: { u: 3, c: 2, m: 0, t: "Correctly escalated but the gap is the problem." } },
  { c: "cl_north", u: "u_north_staff", d: 19, q: "Do bank staff follow the same rota rules?", a: null, cite: null, conf: 0.34, esc: "No published entry distinguishes bank staff from substantive staff.", r: { u: 3, c: 3, m: 5, t: null } },
  { c: "cl_north", u: "u_north_staff", d: 22, q: "Who signs off study leave?", a: null, cite: null, conf: 0.17, esc: "No published entry covers study leave.", r: { u: 2, c: 2, m: 0, t: null } },

  // Vantage — paused engagement, thin and old activity
  { c: "cl_vantage", u: "u_admin", d: 46, q: "Which partner approves an engagement letter?", a: null, cite: null, conf: 0.28, esc: "No published Knowledge Base entry covers engagement letter approval.", r: null },
  { c: "cl_vantage", u: "u_admin", d: 52, q: "What's the conflict check process?", a: null, cite: null, conf: 0.25, esc: "No published Knowledge Base entry covers conflict checks.", r: null },
];

/* ---------- Compass Discovery + Crossroads ---------- */

const discoveries = [
  {
    id: "cd_harbour", clientId: "cl_harbour", runById: "u_admin", status: "FINALIZED",
    createdAt: ago(22), updatedAt: ago(16), finalizedAt: ago(16),
    ownershipClarityNotes:
      "Nobody could name a single owner for client onboarding. Three people each own a slice and assume one of the others owns the join. The gap is where things stall.",
    processDocumentationNotes:
      "One onboarding checklist exists, last edited fourteen months ago, and two of the four systems it names have been replaced. Everything real lives in one senior associate's head.",
    toolingNotes:
      "Outlook, a shared drive, and a practice management tool used mostly as a billing ledger. No workflow tooling. Handoffs happen by forwarded email.",
    decisionLatencyNotes:
      "Two to four days for a routine approval, driven almost entirely by waiting for the one person who knows the answer to come back from client work.",
    repeatRequestVolumeNotes:
      "The same eight or nine questions come up every week — mostly 'who signs this' and 'what's the current template'. Roughly 40% of internal email volume by their own estimate.",
    frictionPoints: [
      { id: "fp_h1", description: "New client onboarding stalls waiting on an unnamed approver", reportedBy: "Operations Manager", currentWorkaroundCost: "2–4 days per client, ~6 clients/month", impact: 5, frequency: 4, fixabilityWithAI: 4 },
      { id: "fp_h2", description: "Same policy questions asked repeatedly by email", reportedBy: "Senior Associate", currentWorkaroundCost: "~5 hrs/week of one senior person's time", impact: 4, frequency: 5, fixabilityWithAI: 5 },
      { id: "fp_h3", description: "Template versions diverge across the shared drive", reportedBy: "Practice Lead", currentWorkaroundCost: "Rework on roughly 1 in 8 documents", impact: 4, frequency: 3, fixabilityWithAI: 3 },
      { id: "fp_h4", description: "No record of why a fee exception was granted", reportedBy: "Finance", currentWorkaroundCost: "Occasional write-offs, hard to quantify", impact: 3, frequency: 2, fixabilityWithAI: 2 },
    ],
    crossroads: {
      id: "cr_harbour", status: "PRESENTED", decision: "UNDECIDED",
      chosenFrictionPointId: null, agreedMetric: null,
      createdAt: ago(15), decidedAt: null, createdById: "u_admin",
    },
  },
  {
    id: "cd_meridian", clientId: "cl_meridian", runById: "u_admin", status: "DRAFT",
    createdAt: ago(8), updatedAt: ago(2), finalizedAt: null,
    ownershipClarityNotes:
      "Supplier queries land in a shared inbox with no rota. Whoever opens it first deals with it, or doesn't.",
    processDocumentationNotes:
      "Nothing written down for supplier onboarding. A spreadsheet tracks the outcome but not the steps.",
    toolingNotes: "",
    decisionLatencyNotes: "",
    repeatRequestVolumeNotes: "",
    frictionPoints: [
      { id: "fp_m1", description: "Supplier queries sit unclaimed in a shared inbox", reportedBy: "Procurement Lead", currentWorkaroundCost: "Est. 30+ emails/week, no SLA", impact: 4, frequency: 5, fixabilityWithAI: 4 },
      { id: "fp_m2", description: "Goods-in discrepancies resolved ad hoc by phone", reportedBy: "Warehouse Manager", currentWorkaroundCost: "No audit trail; disputes lost by default", impact: 5, frequency: 3, fixabilityWithAI: 3 },
    ],
    crossroads: null,
  },
  {
    id: "cd_acme", clientId: "cl_acme", runById: "u_admin", status: "FINALIZED",
    createdAt: ago(198), updatedAt: ago(190), finalizedAt: ago(190),
    ownershipClarityNotes:
      "Ownership is written down but not findable. People know it exists and ask a human anyway because searching the intranet is slower than asking.",
    processDocumentationNotes:
      "Good coverage on finance and IT process, thin on depot operations. The documented parts are accurate.",
    toolingNotes: "ServiceNow, Coupa, Concur, Workday, plus a Fleet app. Well tooled; poorly indexed.",
    decisionLatencyNotes: "Under a day when the right person is asked, up to three days when the request bounces.",
    repeatRequestVolumeNotes:
      "Service desk logged 1,400 'who owns this' style tickets last quarter. That number is the whole case.",
    frictionPoints: [
      { id: "fp_a1", description: "Staff ask humans for answers that are already documented", reportedBy: "IT Service Desk Lead", currentWorkaroundCost: "~1,400 tickets/quarter, avg 12 min each", impact: 5, frequency: 5, fixabilityWithAI: 5 },
      { id: "fp_a2", description: "Approval thresholds misremembered, causing rework", reportedBy: "Finance Ops", currentWorkaroundCost: "~1 in 10 POs bounced back", impact: 4, frequency: 4, fixabilityWithAI: 4 },
      { id: "fp_a3", description: "Depot process knowledge undocumented", reportedBy: "Depot Supervisor", currentWorkaroundCost: "Single points of failure at three sites", impact: 5, frequency: 3, fixabilityWithAI: 2 },
    ],
    crossroads: {
      id: "cr_acme", status: "DECIDED", decision: "FIX_WITH_ROZADA",
      chosenFrictionPointId: "fp_a1", createdAt: ago(188), decidedAt: ago(185), createdById: "u_admin",
      agreedMetric:
        "Reduce 'who owns this' service desk tickets by 40% within one quarter, measured against the 1,400/quarter baseline from Q1.",
    },
  },
  {
    id: "cd_vantage", clientId: "cl_vantage", runById: "u_admin", status: "FINALIZED",
    createdAt: ago(290), updatedAt: ago(284), finalizedAt: ago(284),
    ownershipClarityNotes: "Clear at partner level, vague below it.",
    processDocumentationNotes: "Extensive but written for auditors, not for the people doing the work.",
    toolingNotes: "Heavily bespoke internal system, limited integration surface.",
    decisionLatencyNotes: "Fast in theory, slow in practice — approvals batch around partner availability.",
    repeatRequestVolumeNotes: "Moderate. Mostly template and precedent lookups.",
    frictionPoints: [
      { id: "fp_v1", description: "Precedent lookups take an associate 20+ minutes", reportedBy: "Associate", currentWorkaroundCost: "~4 hrs/week/associate", impact: 4, frequency: 4, fixabilityWithAI: 4 },
      { id: "fp_v2", description: "Engagement letters re-drafted from scratch", reportedBy: "Practice Manager", currentWorkaroundCost: "2 hrs per engagement", impact: 3, frequency: 4, fixabilityWithAI: 4 },
    ],
    crossroads: {
      id: "cr_vantage", status: "DECIDED", decision: "FIX_WITH_ROZADA",
      chosenFrictionPointId: "fp_v1", createdAt: ago(282), decidedAt: ago(280), createdById: "u_admin",
      agreedMetric: "Cut average precedent lookup time from 20 minutes to under 5, measured by sampled timing over two weeks.",
    },
  },
];

/* ---------- Reports (Phase 6 snapshots) ---------- */

const reports = [
  {
    id: "rep_acme_q2", clientId: "cl_acme", generatedById: "u_admin", status: "GENERATED",
    periodStart: ago(97), periodEnd: ago(7), createdAt: ago(7),
    healthScoreBaseline: 64, healthScoreCurrent: 81,
    avgUsefulness: 4.5, avgConfidence: 4.3,
    totalTimeSavedMinutes: 189, reviewCount: 11, workflowRunCount: 34, escalationCount: 6,
    crossroadsAgreedMetric:
      "Reduce 'who owns this' service desk tickets by 40% within one quarter, measured against the 1,400/quarter baseline from Q1.",
  },
  {
    id: "rep_acme_q1", clientId: "cl_acme", generatedById: "u_admin", status: "ARCHIVED",
    periodStart: ago(188), periodEnd: ago(98), createdAt: ago(98),
    healthScoreBaseline: 58, healthScoreCurrent: 64,
    avgUsefulness: 3.9, avgConfidence: 3.6,
    totalTimeSavedMinutes: 74, reviewCount: 5, workflowRunCount: 14, escalationCount: 4,
    crossroadsAgreedMetric:
      "Reduce 'who owns this' service desk tickets by 40% within one quarter, measured against the 1,400/quarter baseline from Q1.",
  },
  {
    id: "rep_north", clientId: "cl_north", generatedById: "u_admin", status: "GENERATED",
    periodStart: ago(75), periodEnd: ago(4), createdAt: ago(4),
    healthScoreBaseline: 72, healthScoreCurrent: 60,
    avgUsefulness: 2.9, avgConfidence: 2.7,
    totalTimeSavedMinutes: 35, reviewCount: 7, workflowRunCount: 9, escalationCount: 7,
    crossroadsAgreedMetric: null,
  },
];

/* ---------- Audit log ---------- */

const auditSeed = [
  { d: 2, actorId: "u_owner", clientId: "cl_acme", action: "KB_ENTRY_UPDATED", targetType: "KnowledgeBaseEntry", targetId: "kb_vpn" },
  { d: 4, actorId: "u_admin", clientId: "cl_acme", action: "REPORT_GENERATED", targetType: "Report", targetId: "rep_acme_q2" },
  { d: 7, actorId: "u_admin", clientId: "cl_harbour", action: "CROSSROADS_PRESENTED", targetType: "CrossroadsReport", targetId: "cr_harbour" },
  { d: 16, actorId: "u_admin", clientId: "cl_harbour", action: "DISCOVERY_FINALIZED", targetType: "CompassDiscovery", targetId: "cd_harbour" },
  { d: 185, actorId: "u_admin", clientId: "cl_acme", action: "CROSSROADS_DECIDED", targetType: "CrossroadsReport", targetId: "cr_acme" },
];

window.SEED = { DAY, now, ago, clients, users, knowledgeBase, seedRuns, discoveries, reports, auditSeed };
