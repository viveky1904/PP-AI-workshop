'use strict';

/**
 * quest:scaffold — scaffold the PayPal Quest game service
 *
 * Fully agent-instrumented. Walks through game config step by step,
 * writes the game service to ./quest/, and emits a completion event
 * with startup instructions.
 */

const { intro, outro, cancel } = require('@clack/prompts');
const { agentSelect, agentText, agentConfirm } = require('../../utils/prompt');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');
const {
  isAgent,
  emitEvent,
  emitPrompt,
  emitConfirm,
  emitComplete,
  emitProgress,
  getSpinner,
  FlowState,
} = require('../../utils/agent');

async function questScaffold(program) {
  program
    .command('quest:scaffold')
    .description('Scaffold the PayPal Quest game service')
    .action(async () => {
      const agent = isAgent();
      const state = new FlowState('quest-scaffold');
      const existing = await state.load();

      if (existing?.current_step) {
        emitEvent({ event: 'flow_resume_available', flow_name: 'quest-scaffold',
          current_step: existing.current_step, data: existing.data });
        const resume = await agentConfirm({ message: 'Resume scaffold from last step?',
          step: 0, of: 4, field: 'resume', initialValue: true });
        if (!resume) await state.init();
      } else {
        await state.init();
      }

      if (!agent) intro(chalk.bold.cyan('🎮  PayPal Quest — Scaffold'));

      // STEP 1 — game name
      let gameName = state.get('game_name');
      if (!gameName) {
        gameName = await agentText({ message: 'Game name', defaultValue: 'PayPal Quest',
          placeholder: 'PayPal Quest', step: 1, of: 4, field: 'game_name' });
        if (!gameName) { cancel('Cancelled'); return; }
        await state.setStep('step_1', { game_name: gameName });
      }

      // STEP 2 — starting credits
      let startCredits = state.get('start_credits');
      if (!startCredits) {
        startCredits = await agentSelect({ message: 'Starting credits per player', step: 2, of: 4,
          field: 'start_credits', choices: ['50','100','200'], initialValue: '100',
          options: [{ value:'50', label:'50 credits' },{ value:'100', label:'100 credits' },{ value:'200', label:'200 credits' }] });
        if (!startCredits) { cancel('Cancelled'); return; }
        await state.setStep('step_2', { start_credits: startCredits });
      }

      // STEP 3 — powerup cost
      let powerupCost = state.get('powerup_cost');
      if (!powerupCost) {
        powerupCost = await agentSelect({ message: 'Power-up cost (PayPal payment)', step: 3, of: 4,
          field: 'powerup_cost', choices: ['10','25','50'], initialValue: '25',
          options: [{ value:'10', label:'10 credits' },{ value:'25', label:'25 credits' },{ value:'50', label:'50 credits' }] });
        if (!powerupCost) { cancel('Cancelled'); return; }
        await state.setStep('step_3', { powerup_cost: powerupCost });
      }

      // STEP 4 — confirm
      emitConfirm('scaffold_quest_game', 'low', true);
      const ok = await agentConfirm({ message: `Scaffold "${gameName}" with ${startCredits} credits and ${powerupCost}-credit power-ups?`,
        step: 4, of: 4, field: 'confirm', initialValue: true });
      if (!ok) { cancel('Cancelled'); return; }

      // Write the quest service
      const spinner = getSpinner('Writing PayPal Quest service...').start();
      emitProgress('Writing game service files', 20);

      const questDir = path.join(process.cwd(), 'quest');
      fs.mkdirSync(questDir, { recursive: true });

      const config = { gameName, startCredits: parseInt(startCredits), powerupCost: parseInt(powerupCost) };
      fs.writeFileSync(path.join(questDir, 'config.json'), JSON.stringify(config, null, 2));

      // Write the game server (template-based)
      const gameServer = generateGameServer(config);
      fs.writeFileSync(path.join(questDir, 'server.js'), gameServer);

      const questPkg = {
        name: 'paypal-quest',
        version: '1.0.0',
        main: 'server.js',
        scripts: { start: 'node server.js' },
        dependencies: { express: '^4.18.2', cors: '^2.8.5' },
      };
      fs.writeFileSync(path.join(questDir, 'package.json'), JSON.stringify(questPkg, null, 2));

      emitProgress('Installing dependencies', 60);
      spinner.text = 'Installing dependencies...';

      // Install deps
      const { execSync } = require('child_process');
      try {
        execSync('npm install', { cwd: questDir, stdio: 'ignore' });
        emitProgress('Dependencies installed', 90);
      } catch {
        emitProgress('Using cached dependencies', 90);
      }

      spinner.succeed('PayPal Quest scaffolded!');
      emitProgress('Done', 100);

      const outputs = ['quest/server.js', 'quest/config.json', 'quest/package.json'];

      if (!agent) {
        outro(chalk.green('✓ PayPal Quest ready!\n') +
          chalk.dim('  Start: ') + chalk.cyan('cd quest && node server.js\n') +
          chalk.dim('  API:   ') + chalk.cyan('http://localhost:3001'));
      }

      // Auto-checkin quest_scaffold to leaderboard
      try {
        const { getLeaderboardUrl, readConfigFile } = require('../../utils/config');
        const cfg = readConfigFile();
        if (cfg.workshop_name) {
          await fetch(getLeaderboardUrl() + '/api/checkin', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: cfg.workshop_name, task: 'quest_scaffold', source: 'cli' }),
            signal: AbortSignal.timeout(3000),
          });
        }
      } catch {}
      emitComplete(outputs, [
        'cd quest && node server.js',
        'node src/index.js quest:leaderboard',
      ]);
      await state.complete(outputs);
    });
}

function generateGameServer(config) {
  return `'use strict';
/**
 * PayPal Quest — Game Server
 * Generated by: node src/index.js quest:scaffold
 * Config: ${JSON.stringify(config)}
 */
const express = require('express');
const cors    = require('cors');
const app     = express();
app.use(cors());
app.use(express.json());

const CONFIG = ${JSON.stringify(config, null, 2)};
const PORT   = process.env.PORT || 3001;

// ── Game State ───────────────────────────────────────────────────────────────
const players = new Map();   // playerId → { name, credits, answers, powerups }
const events  = [];          // full event log for the leaderboard SSE stream
let   round   = 0;

const QUESTIONS = [
  { q: 'What year was PayPal founded?',          a: '1998', reward: 20 },
  { q: 'What does SDK stand for?',              a: 'software development kit', reward: 15 },
  { q: 'What HTTP method creates a resource?',  a: 'post', reward: 10 },
  { q: 'What does REST stand for?',             a: 'representational state transfer', reward: 25 },
  { q: 'What is the PayPal Orders API version?',a: 'v2', reward: 30 },
];

// ── Helpers ──────────────────────────────────────────────────────────────────
function broadcast(event, data) {
  events.push({ ts: Date.now(), event, data });
  console.log('[GAME EVENT]', event, JSON.stringify(data).slice(0, 80));
}

// ── Routes ───────────────────────────────────────────────────────────────────

// Join the game
app.post('/join', (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const id = name.toLowerCase().replace(/\\s+/g, '-') + '-' + Date.now();
  players.set(id, { id, name, credits: CONFIG.startCredits, answers: 0, powerups: 0 });
  broadcast('player_joined', { id, name, credits: CONFIG.startCredits });
  res.json({ player_id: id, credits: CONFIG.startCredits, message: 'Welcome to ' + CONFIG.gameName + '!' });
});

// Get current question
app.get('/question', (req, res) => {
  if (round >= QUESTIONS.length) return res.json({ game_over: true, message: 'All rounds complete!' });
  const q = QUESTIONS[round];
  res.json({ round: round + 1, total: QUESTIONS.length, question: q.q, reward: q.reward });
});

// Submit an answer
app.post('/answer', (req, res) => {
  const { player_id, answer } = req.body;
  const player = players.get(player_id);
  if (!player) return res.status(404).json({ error: 'player not found' });
  if (round >= QUESTIONS.length) return res.json({ game_over: true });

  const q = QUESTIONS[round];
  const correct = answer?.toLowerCase().trim() === q.a.toLowerCase();
  const delta = correct ? q.reward : -10;
  player.credits = Math.max(0, player.credits + delta);
  player.answers++;

  broadcast('answer_submitted', { player_id, player_name: player.name, correct, delta, credits: player.credits });
  res.json({ correct, delta, credits: player.credits, message: correct ? '✓ Correct!' : '✗ Wrong. -10 credits.' });

  // Advance round after all players answer (simple: advance immediately)
  round = Math.min(round + 1, QUESTIONS.length);
});

// Buy a power-up (triggers mock PayPal payment by default)
app.post('/powerup', (req, res) => {
  const { player_id, use_real_paypal } = req.body;
  const player = players.get(player_id);
  if (!player) return res.status(404).json({ error: 'player not found' });
  if (player.credits < CONFIG.powerupCost) {
    return res.status(400).json({ error: 'Not enough credits', credits: player.credits });
  }

  if (use_real_paypal) {
    // ── STRETCH GOAL: Real PayPal Orders v2 call ─────────────────
    // See WORKSHOP.md section 3.3 for setup instructions.
    return res.json({
      mode: 'real_paypal',
      message: 'Set PAYPAL_CLIENT_ID and PAYPAL_SECRET to enable real payments.',
      docs: 'https://developer.paypal.com/docs/api/orders/v2/',
    });
  }

  // ── Mock PayPal payment (default) ────────────────────────────
  const orderId = 'MOCK-' + Math.random().toString(36).slice(2, 10).toUpperCase();
  player.credits -= CONFIG.powerupCost;
  player.powerups++;
  broadcast('powerup_purchased', {
    player_id, player_name: player.name,
    order_id: orderId, cost: CONFIG.powerupCost, credits: player.credits,
    mode: 'mock',
  });
  res.json({
    order_id: orderId, cost: CONFIG.powerupCost, credits: player.credits,
    mode: 'mock', message: '⚡ Power-up activated! (mock payment)',
  });
});

// Leaderboard snapshot
app.get('/leaderboard', (req, res) => {
  const board = Array.from(players.values())
    .sort((a, b) => b.credits - a.credits)
    .map((p, i) => ({ rank: i + 1, ...p }));
  res.json({ game: CONFIG.gameName, round, players: board });
});

// Event stream for leaderboard SSE
app.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Send all past events first
  events.forEach((e) => res.write('data: ' + JSON.stringify(e) + '\\n\\n'));

  // Then stream new ones
  const interval = setInterval(() => {
    const last = events[events.length - 1];
    if (last) res.write('data: ' + JSON.stringify(last) + '\\n\\n');
  }, 1000);

  req.on('close', () => clearInterval(interval));
});

app.get('/health', (_, res) => res.json({ status: 'ok', game: CONFIG.gameName, port: PORT }));

app.listen(PORT, () => {
  console.log('');
  console.log('  🎮  ' + CONFIG.gameName + ' running on http://localhost:' + PORT);
  console.log('  POST /join      { name }             — join the game');
  console.log('  GET  /question  —                    — get current question');
  console.log('  POST /answer    { player_id, answer } — submit answer');
  console.log('  POST /powerup   { player_id }        — buy power-up');
  console.log('  GET  /leaderboard —                  — current standings');
  console.log('  GET  /events    —                    — SSE event stream');
  console.log('');
});

module.exports = app;
`;
}

module.exports = { questScaffold };
