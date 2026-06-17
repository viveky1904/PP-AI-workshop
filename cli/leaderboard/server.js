'use strict';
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
  } catch { res.write('data: {"event":"error","message":"Quest service unavailable"}\n\n'); }
});

app.listen(PORT, () => {
  console.log('');
  console.log('  📊  PayPal Quest — Live Standings running on http://localhost:' + PORT);
  console.log('  Open in browser for the big screen view');
  console.log('');
});
