# Rozada — interactive prototype

A complete, clickable prototype of **Rozada**, an AI operations consultancy
platform. Every screen, every role, end to end.

**Live:** https://nimblesam.github.io/rozada-prototype/

This is a design and specification artifact, not the product. The real
application is a private Next.js 16 / Prisma / PostgreSQL codebase; this
prototype runs entirely in the browser with no backend, no build step and no
dependencies.

---

## What it demonstrates

Rozada's methodology is a single loop — **friction → identify → understand →
implement → measure → analyse → improve → repeat**. Every screen serves a
stage of it. The **Screen map** button in the prototype bar lays out which
screen belongs to which stage.

### Roles

Switch freely with **View as** in the top bar. Each role sees only its own
surface, and the role gate is enforced on the route, not just in the nav.

| Role | Sees | Decides |
|---|---|---|
| Admin | Portfolio across every client, Compass Discovery, knowledge gaps, reports | Where to spend delivery time this week |
| Client Owner | Own organisation: Health Score, feedback, adoption | Renew, expand, or raise a concern |
| Staff | Own activity and the Ask surface | Whether to trust the tool again |
| Executive | One periodic digest against the agreed baseline | Fund, hold, or cut |
| Prospective Client | Their own Crossroads Report preview, nothing else | A confident yes or no |

### Things worth actually clicking

- **Ask** (as Staff) — ask a question. The Routing Agent retrieves over the
  published Knowledge Base and either answers *with a citation* or tells you
  it isn't confident and opens a task. Try `Who owns VPN access requests?`
  for the answer path and `How do I report a near miss in the yard?` for the
  escalation path. Open **Agent trace** to see the confidence and threshold.
- **Rate an answer** — the review feeds the Client Owner's feedback summary,
  the Staff time-saved figure, and recomputes the Health Score live.
- **Knowledge gaps** (as Admin) — escalations clustered by keyword overlap.
  Escalate a few questions in Ask and watch the backlog grow.
- **Compass Discovery → Crossroads** (as Admin) — score friction points on
  the Impact × Frequency × Fixability rubric, finalize, then try to choose
  "Fix it with Rozada" *without* naming a metric. It won't let you, and it
  won't wipe the fields you already filled in.
- **Notifications** — the Health Score drop rule has already fired for
  Northwind Health, with its real 13-point drop.

### Honest gaps

**Honest gaps on** (top bar) marks, in place, everything that is not yet real:
what's unbuilt, what's deliberately out of scope, what's a known limitation,
and where the prototype takes a shortcut. Toggle it off for a clean demo.

---

## Data

All demonstration data is **synthetic**. Every client, person, question,
comment and number is invented for this prototype. Nothing here is a real
customer, a real result, or a benchmark. **Reset data** restores the seed.

The Health Score, the friction ranking and the gap clustering are genuine
ports of the real implementations, so their numbers are internally consistent
rather than typed in:

- **Health Score** — usefulness 40%, confidence 30%, (1 − escalation rate) 30%
- **Friction score** — Impact × Frequency × Fixability-with-AI, 1–5 each, max 125
- **Gap clustering** — keyword overlap, no embeddings and no model dependency

Retrieval in Ask is deterministic keyword overlap standing in for the real
LLM call, which is flagged wherever it surfaces.

---

## Running it locally

No build, no install. Open `index.html`, or serve the folder:

```bash
python3 -m http.server 8777
```

## Files

| File | What's in it |
|---|---|
| `index.html` | Shell and the direction contract |
| `styles.css` | Design system |
| `data.js` | Seeded synthetic data, shaped to mirror the Prisma schema |
| `app.js` | Router, the three agents, and every screen |
