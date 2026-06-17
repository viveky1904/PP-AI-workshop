'use strict';

/**
 * quest:leaderboard — scaffold the live leaderboard web service
 */

const { intro, outro, cancel } = require('@clack/prompts');
const { agentText, agentConfirm } = require('../../utils/prompt');
const chalk = require('chalk');
const fs = require('fs');
const path = require('path');
const {
  isAgent, emitPrompt, emitConfirm, emitComplete, emitProgress, getSpinner, FlowState,
} = require('../../utils/agent');

async function questLeaderboard(program) {
  program
    .command('quest:leaderboard')
    .description('Scaffold the live leaderboard service')
    .action(async () => {
      const agent = isAgent();
      const state = new FlowState('quest-leaderboard');
      await state.load();
      if (!state.state) await state.init();
      if (!agent) intro(chalk.bold.yellow('📊  PayPal Quest — Live Leaderboard'));

      // STEP 1 — title
      let title = state.get('title');
      if (!title) {
        title = await agentText({ message: 'Leaderboard title', defaultValue: 'PayPal Quest — Live Standings',
          placeholder: 'PayPal Quest — Live Standings', step: 1, of: 2, field: 'title' });
        if (!title) { cancel('Cancelled'); return; }
        await state.setStep('step_1', { title });
      }

      // STEP 2 — confirm
      emitConfirm('scaffold_leaderboard', 'low', true);
      const ok = await agentConfirm({ message: `Scaffold leaderboard "${title}"?`, step: 2, of: 2, field: 'confirm', initialValue: true });
      if (!ok) { cancel('Cancelled'); return; }

      const spinner = getSpinner('Writing leaderboard service...').start();
      emitProgress('Writing leaderboard files', 30);

      const lbDir = path.join(process.cwd(), 'leaderboard');
      fs.mkdirSync(lbDir, { recursive: true });

      // Preserve a pre-shipped server.js — only write if it doesn't already exist
      const serverPath = path.join(lbDir, 'server.js');
      if (!fs.existsSync(serverPath)) {
        fs.writeFileSync(serverPath, generateLeaderboardServer(title));
      }
      const htmlPath = path.join(lbDir, 'index.html');
      if (!fs.existsSync(htmlPath)) {
        fs.writeFileSync(htmlPath, generateLeaderboardHTML(title));
      }
      const pkg = { name: 'paypal-quest-leaderboard', version: '1.0.0', main: 'server.js',
        scripts: { start: 'node server.js' }, dependencies: { express: '^4.18.2', cors: '^2.8.5' } };
      fs.writeFileSync(path.join(lbDir, 'package.json'), JSON.stringify(pkg, null, 2));

      emitProgress('Installing dependencies', 70);
      spinner.text = 'Installing dependencies...';
      const { execSync } = require('child_process');
      try { execSync('npm install', { cwd: lbDir, stdio: 'ignore' }); } catch {}

      emitProgress('Done', 100);
      spinner.succeed('Leaderboard scaffolded!');

      const outputs = ['leaderboard/server.js', 'leaderboard/index.html'];
      if (!agent) {
        outro(chalk.green('✓ Leaderboard ready!\n') +
          chalk.dim('  Start: ') + chalk.cyan('cd leaderboard && node server.js\n') +
          chalk.dim('  Open:  ') + chalk.cyan('http://localhost:3002'));
      }
      // Auto-checkin quest_leaderboard
      try {
        const { getLeaderboardUrl, readConfigFile } = require('../../utils/config');
        const cfg = readConfigFile();
        if (cfg.workshop_name) {
          await fetch(getLeaderboardUrl() + '/api/checkin', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: cfg.workshop_name, task: 'quest_leaderboard', source: 'cli' }),
            signal: AbortSignal.timeout(3000),
          });
        }
      } catch {}
      emitComplete(outputs, ['cd leaderboard && node server.js', 'open http://localhost:3002']);
      await state.complete(outputs);
    });
}

function generateLeaderboardServer(title) {
  return `'use strict';
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const app     = express();
const PORT    = process.env.PORT || 3002;
const QUEST_URL = process.env.QUEST_URL || 'http://localhost:3001';

app.use(cors());
app.use(express.json());
app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'index.html')));

// Proxy leaderboard data from the quest service
app.get('/api/leaderboard', async (req, res) => {
  try {
    const r = await fetch(QUEST_URL + '/leaderboard');
    res.json(await r.json());
  } catch { res.json({ players: [], error: 'Quest service not running' }); }
});

// Proxy SSE event stream from quest service
app.get('/api/events', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  try {
    const r = await fetch(QUEST_URL + '/events');
    const reader = r.body.getReader();
    const pump = async () => {
      const { done, value } = await reader.read();
      if (done) return;
      res.write(new TextDecoder().decode(value));
      pump();
    };
    pump();
    req.on('close', () => reader.cancel());
  } catch { res.write('data: {"event":"error","message":"Quest service unavailable"}\\n\\n'); }
});

app.listen(PORT, () => {
  console.log('');
  console.log('  📊  ${title} running on http://localhost:' + PORT);
  console.log('  Open in browser for the big screen view');
  console.log('');
});
`;
}

function generateLeaderboardHTML(title) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #0A0E1A; color: #E8ECF4; font-family: 'Courier New', monospace;
           min-height: 100vh; padding: 2rem; }
    h1 { font-size: 2.5rem; color: #00C2FF; text-align: center; margin-bottom: 0.5rem; letter-spacing: 0.05em; }
    .subtitle { text-align: center; color: #6B7A99; margin-bottom: 2.5rem; font-size: 1rem; }
    .status { text-align: center; color: #00E5A0; margin-bottom: 2rem; font-size: 0.9rem; }
    .board { max-width: 860px; margin: 0 auto; }
    .row { display: grid; grid-template-columns: 3rem 1fr 8rem 8rem;
           align-items: center; gap: 1rem; padding: 1rem 1.5rem;
           border-radius: 10px; margin-bottom: 0.75rem;
           background: #111827; border: 1px solid #1E2D45;
           transition: all 0.3s ease; }
    .row.rank-1 { border-color: #FFD166; background: #1a1608; }
    .row.rank-2 { border-color: #9B59FF; background: #120d1a; }
    .row.rank-3 { border-color: #00C2FF; background: #081219; }
    .row:hover { transform: translateX(4px); }
    .rank { font-size: 1.4rem; font-weight: bold; color: #6B7A99; text-align: center; }
    .rank-1 .rank { color: #FFD166; }
    .rank-2 .rank { color: #9B59FF; }
    .rank-3 .rank { color: #00C2FF; }
    .name { font-size: 1.2rem; font-weight: bold; }
    .credits { font-size: 1.4rem; color: #00E5A0; text-align: right; }
    .powerups { font-size: 0.85rem; color: #FF8C42; text-align: right; }
    .event-feed { max-width: 860px; margin: 2rem auto 0; }
    .event-feed h2 { color: #6B7A99; font-size: 0.85rem; letter-spacing: 0.1em;
                     text-transform: uppercase; margin-bottom: 1rem; }
    .event { font-size: 0.85rem; color: #6B7A99; padding: 0.3rem 0;
             border-bottom: 1px solid #1E2D45; }
    .event.correct { color: #00E5A0; }
    .event.wrong   { color: #FF4757; }
    .event.powerup { color: #FF8C42; }
    .event.join    { color: #00C2FF; }
    .empty { text-align: center; color: #2E3A52; padding: 3rem;
             font-size: 1.1rem; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <p class="subtitle">Live · Updates in real time</p>
  <p class="status" id="status">Connecting to game...</p>
  <div class="board" id="board"><div class="empty">Waiting for players to join...</div></div>
  <div class="event-feed">
    <h2>Event Feed</h2>
    <div id="feed"></div>
  </div>

  <script>
    const board  = document.getElementById('board');
    const feed   = document.getElementById('feed');
    const status = document.getElementById('status');

    async function refreshBoard() {
      try {
        const r = await fetch('/api/leaderboard');
        const d = await r.json();
        if (!d.players?.length) {
          board.innerHTML = '<div class="empty">Waiting for players to join...</div>';
          return;
        }
        board.innerHTML = d.players.map(p => \`
          <div class="row rank-\${p.rank}">
            <div class="rank">\${p.rank <= 3 ? ['🥇','🥈','🥉'][p.rank-1] : p.rank}</div>
            <div class="name">\${p.name}</div>
            <div class="credits">\${p.credits} cr</div>
            <div class="powerups">\${p.powerups > 0 ? '⚡ ×' + p.powerups : ''}</div>
          </div>\`).join('');
        status.textContent = 'Round ' + d.round + ' · ' + d.players.length + ' players';
      } catch { status.textContent = 'Quest service not running yet'; }
    }

    function addFeedEvent(e) {
      const el = document.createElement('div');
      const ts = new Date(e.ts || Date.now()).toLocaleTimeString();
      let cls = 'event';
      let text = '';
      if (e.event === 'answer_submitted') {
        cls += e.data.correct ? ' correct' : ' wrong';
        text = \`\${ts} · \${e.data.player_name} answered \${e.data.correct ? '✓ correctly' : '✗ wrong'} (\${e.data.delta > 0 ? '+' : ''}\${e.data.delta} cr)\`;
      } else if (e.event === 'powerup_purchased') {
        cls += ' powerup';
        text = \`\${ts} · \${e.data.player_name} bought a power-up ⚡ (\${e.data.mode === 'mock' ? 'mock payment' : 'PayPal order ' + e.data.order_id})\`;
      } else if (e.event === 'player_joined') {
        cls += ' join';
        text = \`\${ts} · \${e.data.name} joined with \${e.data.credits} credits\`;
      } else { return; }
      el.className = cls;
      el.textContent = text;
      feed.prepend(el);
      if (feed.children.length > 20) feed.removeChild(feed.lastChild);
    }

    // SSE
    const sse = new EventSource('/api/events');
    sse.onopen = () => { status.textContent = 'Connected · waiting for game events'; refreshBoard(); };
    sse.onerror = () => { status.textContent = 'Quest service not running yet — start it and refresh'; };
    sse.onmessage = (e) => {
      try { const evt = JSON.parse(e.data); addFeedEvent(evt); refreshBoard(); } catch {}
    };

    setInterval(refreshBoard, 5000);
    refreshBoard();
  </script>
</body>
</html>
`;
}

module.exports = { questLeaderboard };
