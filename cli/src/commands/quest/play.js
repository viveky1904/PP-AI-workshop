'use strict';

/**
 * quest:play — play a round of PayPal Quest via the CLI
 * Fully agent-instrumented so Claude Code can drive the game.
 */

const { intro, outro, cancel } = require('@clack/prompts');
const { agentSelect, agentText, agentConfirm } = require('../../utils/prompt');
const chalk = require('chalk');
const { isAgent, emitPrompt, emitComplete, emitError, emitEvent, getSpinner } = require('../../utils/agent');

const QUEST_URL = process.env.QUEST_URL || 'http://localhost:3001';

async function api(method, endpoint, body) {
  const res = await fetch(QUEST_URL + endpoint, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || res.statusText);
  }
  return res.json();
}

async function questPlay(program) {
  program
    .command('quest:play')
    .description('Play a round of PayPal Quest (agent-driven)')
    .action(async () => {
      const agent = isAgent();
      if (!agent) intro(chalk.bold.green('🎮  PayPal Quest'));

      // Join the game
      emitPrompt({ type: 'input', step: 1, of: 3, field: 'player_name',
        message: 'Your name', default: 'Agent-Player', resumable: false });
      const playerName = await agentText({ message: 'Your name', defaultValue: 'Agent-Player',
        placeholder: 'Agent-Player', step: 1, of: 3, field: 'player_name' });
      if (!playerName) { cancel('Cancelled'); return; }

      let player;
      try {
        player = await api('POST', '/join', { name: playerName });
      } catch (e) {
        emitError('QUEST_NOT_RUNNING', 'Start the quest service first: cd quest && node server.js', false);
        if (!agent) console.error(chalk.red('\n  ✗ Quest service not running on port 3001.\n  In the tmux layout, switch to the LEFT pane (Ctrl+B ←) and check it started.\n  Or from a separate terminal: npm run start:quest\n'));
        return;
      }

      emitEvent({ event: 'player_joined', player_id: player.player_id, credits: player.credits });
      if (!agent) console.log(chalk.green(`\n  Welcome! You have ${player.credits} credits.\n`));

      // Play rounds
      let playing = true;
      while (playing) {
        let question;
        try { question = await api('GET', '/question'); } catch { break; }
        if (question.game_over) {
          emitEvent({ event: 'game_over', message: question.message });
          break;
        }

        if (!agent) {
          console.log(chalk.cyan(`\n  Round ${question.round}/${question.total}`));
          console.log(chalk.bold(`  ${question.question}`));
          console.log(chalk.dim(`  Reward: +${question.reward} credits\n`));
        }

        emitPrompt({ type: 'input', step: 2, of: 3, field: 'answer',
          message: question.question, default: '',
          meta: { round: question.round, reward: question.reward } });
        const answer = await agentText({ message: question.question, placeholder: 'your answer',
          step: 2, of: 3, field: 'answer', defaultValue: '' });
        if (!answer) break;

        const result = await api('POST', '/answer', { player_id: player.player_id, answer }).catch(() => null);
        if (result) {
          emitEvent({ event: 'answer_result', correct: result.correct, delta: result.delta, credits: result.credits });
          if (!agent) {
            console.log(result.correct
              ? chalk.green(`  ✓ ${result.message} (${result.credits} credits)`)
              : chalk.red(`  ✗ ${result.message} (${result.credits} credits)`));
          }
        }

        // Offer power-up?
        if (result?.credits >= 25) {
          emitPrompt({ type: 'confirm', step: 3, of: 3, field: 'buy_powerup',
            message: 'Buy a power-up for 25 credits? (mock PayPal payment)', default: false });
          const buyPowerup = await agentConfirm({ message: 'Buy a power-up for 25 credits?',
            step: 3, of: 3, field: 'buy_powerup', initialValue: false });
          if (buyPowerup) {
            const pu = await api('POST', '/powerup', { player_id: player.player_id }).catch(() => null);
            if (pu) emitEvent({ event: 'powerup_result', ...pu });
          }
        }

        // Continue?
        if (question.round >= question.total) break;
        emitPrompt({ type: 'confirm', step: 2, of: 3, field: 'continue',
          message: 'Continue to next round?', default: true });
        const cont = await agentConfirm({ message: 'Continue to next round?',
          step: 2, of: 3, field: 'continue', initialValue: true });
        if (!cont) { playing = false; }
      }

      if (!agent) outro(chalk.bold.cyan('Thanks for playing!'));
      // Auto-checkin quest:play to leaderboard
      try {
        const { getLeaderboardUrl, readConfigFile } = require('../../utils/config');
        const cfg = readConfigFile();
        if (cfg.workshop_name) {
          await fetch(getLeaderboardUrl() + '/api/checkin', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: cfg.workshop_name, task: 'quest_play', source: 'cli' }),
            signal: AbortSignal.timeout(3000),
          });
        }
      } catch {}
      emitComplete([], ['node src/index.js quest:leaderboard']);
    });
}

module.exports = { questPlay };
