'use strict';
/**
 * Leaderboard Server
 *
 * Two data sources, one SSE stream:
 *   /api/progress          — workshop attendee task completions
 *   /api/game              — PayPal Quest game scores (proxied from port 3001)
 *   /api/events            — SSE stream (all updates, both views)
 *   POST /api/checkin      — manual or auto checkin from CLI / eval harness
 *   POST /api/game/join    — proxy join to quest service
 */

const express  = require('express');
const cors     = require('cors');
const path     = require('path');
const app      = express();
const PORT     = process.env.PORT || 3002;
const QUEST    = process.env.QUEST_URL || 'http://localhost:3001';

app.use(cors());
app.use(express.json());

// ── Task definitions ──────────────────────────────────────────────────────────
const TASKS = [
  { id: 'todo_1',          label: 'TODO-1',          desc: 'Add emitPrompt() before each prompt',       section: 'Exercise' },
  { id: 'todo_2',          label: 'TODO-2',           desc: 'Add isAgent() + NoopSpinner',               section: 'Exercise' },
  { id: 'todo_3',          label: 'TODO-3',           desc: 'Add FlowState persistence',                 section: 'Exercise' },
  { id: 'todo_4',          label: 'TODO-4',           desc: 'Add emitComplete() on success',             section: 'Exercise' },
  { id: 'eval_pass',          label: 'Evals ✓',          desc: '7/7 sandwich eval tests passing',         section: 'Exercise' },
  { id: 'checkout_todo_1',   label: 'PAY-1',            desc: 'Implement getAccessToken() OAuth2',        section: 'PayPal' },
  { id: 'checkout_todo_2',   label: 'PAY-2',            desc: 'Implement createOrder() v2 API',          section: 'PayPal' },
  { id: 'checkout_todo_3',   label: 'PAY-3',            desc: 'Implement captureOrder()',                section: 'PayPal' },
  { id: 'checkout_todo_4',   label: 'PAY-4',            desc: 'Call emitComplete with receipt',          section: 'PayPal' },
  { id: 'checkout_eval',     label: 'Checkout Evals ✓', desc: 'All PayPal API eval tests pass',          section: 'PayPal' },
  { id: 'quest_play',        label: 'quest:play',       desc: 'Played a round of PayPal Quest',          section: 'Bonus' },
  { id: 'quest_checkout',    label: 'Full Checkout',    desc: 'Completed live PayPal sandbox checkout',  section: 'Bonus' },
];

// ── In-memory state ───────────────────────────────────────────────────────────
// attendees: Map<name, { name, joined_at, tasks: Set<taskId>, score, tokens, elapsed_ms }>
const attendees = new Map();
const eventLog  = [];   // all events for SSE replay

// ── SSE clients ───────────────────────────────────────────────────────────────
const sseClients = new Set();

function broadcast(event, data) {
  const payload = JSON.stringify({ event, data, ts: Date.now() });
  eventLog.push(payload);
  sseClients.forEach((res) => res.write(`data: ${payload}\n\n`));
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function scoreFor(tasks) {
  // Each task worth different points
  const pts = {
    // Section 1 — Sandwich (70 pts)
    todo_1:10, todo_2:10, todo_3:15, todo_4:10, eval_pass:25,
    // Section 2 — PayPal Checkout (80 pts)
    checkout_todo_1:15, checkout_todo_2:15, checkout_todo_3:15, checkout_todo_4:10, checkout_eval:25,
    // Bonus (25 pts)
    quest_play:10, quest_checkout:15,
  };
  return [...tasks].reduce((s, t) => s + (pts[t] || 5), 0);
}

function serializeAttendees() {
  return [...attendees.values()]
    .map((a) => ({ ...a, tasks: [...a.tasks], score: scoreFor(a.tasks) }))
    .sort((a, b) => {
      // Primary: score descending
      if (b.score !== a.score) return b.score - a.score;
      // Secondary: fewer tokens (TPOK) ascending — null means not measured yet
      const at = a.tokens ?? Infinity;
      const bt = b.tokens ?? Infinity;
      if (at !== bt) return at - bt;
      // Tertiary: faster elapsed time ascending
      const ae = a.elapsed_ms ?? Infinity;
      const be = b.elapsed_ms ?? Infinity;
      return ae - be;
    })
    .map((a, i) => ({ rank: i + 1, ...a }));
}

function getOrCreate(name) {
  const key = name.trim().toLowerCase();
  if (!attendees.has(key)) {
    const a = {
      name: name.trim(), key,
      joined_at: new Date().toISOString(),
      tasks: new Set(),
      tokens: null,      // total tokens used (TPOK — lower is better)
      elapsed_ms: null,  // time to complete eval in ms (lower is better)
    };
    attendees.set(key, a);
    broadcast('attendee_joined', { name: a.name });
  }
  return attendees.get(key);
}

// ── Routes ────────────────────────────────────────────────────────────────────

app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'index.html')));

// Workshop progress snapshot
app.get('/api/progress', (_, res) => {
  res.json({ tasks: TASKS, attendees: serializeAttendees() });
});

// SSE stream
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  // Replay past events for new connections
  eventLog.forEach((e) => res.write(`data: ${e}\n\n`));
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

/**
 * POST /api/checkin
 * Body: { name, task, source }
 *   name   — attendee name
 *   task   — task id (e.g. 'todo_1', 'eval_pass', 'quest_scaffold')
 *   source — 'eval' | 'manual' | 'cli'
 */
app.post('/api/checkin', (req, res) => {
  const { name, task, source = 'manual', tokens, elapsed_ms } = req.body;
  if (!name || !task) return res.status(400).json({ error: 'name and task required' });
  const validTask = TASKS.find((t) => t.id === task);
  if (!validTask) return res.status(400).json({ error: `unknown task: ${task}`, valid: TASKS.map((t) => t.id) });

  const attendee = getOrCreate(name);
  const already  = attendee.tasks.has(task);
  attendee.tasks.add(task);

  // Update TPOK / speed metrics if provided (keep best values)
  if (typeof tokens === 'number') {
    attendee.tokens = attendee.tokens === null ? tokens : Math.min(attendee.tokens, tokens);
  }
  if (typeof elapsed_ms === 'number') {
    attendee.elapsed_ms = attendee.elapsed_ms === null ? elapsed_ms : Math.min(attendee.elapsed_ms, elapsed_ms);
  }

  const score = scoreFor(attendee.tasks);
  if (!already) {
    broadcast('task_complete', {
      name: attendee.name, task, task_label: validTask.label,
      score, source, total_tasks: attendee.tasks.size,
      tokens: attendee.tokens, elapsed_ms: attendee.elapsed_ms,
    });
  }

  res.json({ name: attendee.name, task, score, total_tasks: attendee.tasks.size,
             tasks_complete: [...attendee.tasks], already,
             tokens: attendee.tokens, elapsed_ms: attendee.elapsed_ms });
});

// Batch checkin (eval harness sends all passing tests at once)
app.post('/api/checkin/batch', (req, res) => {
  const { name, tasks, source = 'eval', tokens, elapsed_ms } = req.body;
  if (!name || !Array.isArray(tasks)) return res.status(400).json({ error: 'name and tasks[] required' });
  const attendee = getOrCreate(name);
  const newTasks = [];
  tasks.forEach((task) => {
    const validTask = TASKS.find((t) => t.id === task);
    if (validTask && !attendee.tasks.has(task)) {
      attendee.tasks.add(task);
      newTasks.push(task);
    }
  });

  // Update TPOK / speed metrics if provided (keep best values)
  if (typeof tokens === 'number') {
    attendee.tokens = attendee.tokens === null ? tokens : Math.min(attendee.tokens, tokens);
  }
  if (typeof elapsed_ms === 'number') {
    attendee.elapsed_ms = attendee.elapsed_ms === null ? elapsed_ms : Math.min(attendee.elapsed_ms, elapsed_ms);
  }

  if (newTasks.length) {
    broadcast('tasks_batch_complete', {
      name: attendee.name, new_tasks: newTasks, score: scoreFor(attendee.tasks),
      total_tasks: attendee.tasks.size, source,
      tokens: attendee.tokens, elapsed_ms: attendee.elapsed_ms,
    });
  }
  res.json({ name: attendee.name, score: scoreFor(attendee.tasks),
             tasks_complete: [...attendee.tasks], new_tasks: newTasks,
             tokens: attendee.tokens, elapsed_ms: attendee.elapsed_ms });
});

// Proxy: game leaderboard
app.get('/api/game', async (_, res) => {
  try {
    const r = await fetch(`${QUEST}/leaderboard`);
    res.json(await r.json());
  } catch {
    res.json({ players: [], error: 'Quest service not running — start it with: cd quest && node server.js' });
  }
});

// Proxy: game SSE (merged into /api/events via broadcast below)
app.get('/api/game/events-raw', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.flushHeaders();
  try {
    const r = await fetch(`${QUEST}/events`);
    const reader = r.body.getReader();
    const pump = async () => {
      const { done, value } = await reader.read();
      if (done) return;
      const text = new TextDecoder().decode(value);
      // Forward game events to the main SSE bus so the client sees them
      text.split('\n').forEach((line) => {
        if (!line.startsWith('data:')) return;
        try {
          const evt = JSON.parse(line.slice(5));
          broadcast('game_event', evt);
        } catch {}
      });
      pump();
    };
    pump();
    req.on('close', () => reader.cancel());
  } catch {
    res.write('data: {"event":"error","message":"Quest service unavailable"}\n\n');
  }
});

app.get('/health', (_, res) => res.json({ status: 'ok', attendees: attendees.size, port: PORT }));

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log(`  📊  Workshop Leaderboard on http://localhost:${PORT}`);
  console.log(`  POST /api/checkin       { name, task }   — manual checkin`);
  console.log(`  POST /api/checkin/batch { name, tasks[] } — eval auto-report`);
  console.log(`  GET  /api/progress      — workshop standings`);
  console.log(`  GET  /api/game          — PayPal Quest scores`);
  console.log(`  GET  /api/events        — SSE stream (all events)`);
  console.log('');
  console.log(`  Tasks: ${TASKS.map((t) => t.id).join(', ')}`);
  console.log('');
});

module.exports = app;
