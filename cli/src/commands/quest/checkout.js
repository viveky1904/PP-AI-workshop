'use strict';

/**
 * quest:checkout — PayPal Sandbox checkout walkthrough
 *
 * Advanced workshop section (Section 03 Stretch Goal).
 * Demonstrates a real PayPal Orders v2 create → capture flow
 * driven entirely by an AI agent.
 *
 * Works in two modes:
 *   mock mode  — no credentials needed, simulates the full flow
 *   real mode  — set PAYPAL_CLIENT_ID + PAYPAL_SECRET for sandbox payments
 *
 * Run (human):
 *   node cli/src/index.js quest:checkout
 *
 * Run (agent):
 *   WORKSHOP_AGENT_MODE=1 node cli/src/index.js quest:checkout
 */

const chalk = require('chalk');
const { intro, outro, cancel } = require('@clack/prompts');
const { agentSelect, agentText, agentConfirm } = require('../../utils/prompt');
const {
  isAgent, emitEvent, emitPrompt, emitConfirm,
  emitComplete, emitError, getSpinner, FlowState,
} = require('../../utils/agent');
const { getLeaderboardUrl, readConfigFile } = require('../../utils/config');

const QUEST_URL = process.env.QUEST_URL || 'http://localhost:3001';

async function api(method, endpoint, body) {
  const res = await fetch(QUEST_URL + endpoint, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ error: res.statusText }));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

async function questCheckout(program) {
  program
    .command('quest:checkout')
    .description('Buy a power-up with PayPal (sandbox or mock) — advanced section')
    .action(async () => {
      const agent = isAgent();
      if (!agent) intro(chalk.bold.blue('💳  PayPal Quest — Checkout'));

      const state = new FlowState('quest-checkout');
      await state.init();

      // ── Step 1: Get player name ──────────────────────────────────────────
      const playerName = await agentText({
        message: 'Your player name',
        defaultValue: 'Agent-Shopper',
        placeholder: 'Agent-Shopper',
        step: 1, of: 5, field: 'player_name',
      });
      if (!playerName) { cancel('Cancelled'); return; }
      await state.setStep('step_1', { player_name: playerName });

      // Join the game to get a player_id
      let player;
      try {
        player = await api('POST', '/join', { name: playerName });
      } catch {
        emitError('QUEST_NOT_RUNNING', 'Start the quest service: npm run start:quest', false);
        if (!agent) console.error(chalk.red('\n  ✗ Quest service not running on port 3001.\n  In the tmux layout, switch to the LEFT pane (Ctrl+B ←) and check it started.\n  Or from a separate terminal: npm run start:quest\n'));
        return;
      }
      emitEvent({ event: 'player_joined', player_id: player.player_id, credits: player.credits });
      if (!agent) console.log(chalk.green(`\n  Joined as ${playerName} (${player.credits} credits)\n`));

      // ── Step 2: Browse the catalog ───────────────────────────────────────
      let catalog;
      try {
        catalog = await api('GET', '/catalog');
      } catch {
        emitError('CATALOG_UNAVAILABLE', 'Could not load catalog from quest service', false);
        return;
      }

      emitEvent({ event: 'catalog_loaded', items: catalog.items, mode: catalog.paypal_mode });

      if (!agent) {
        console.log(chalk.bold('  Available items:\n'));
        catalog.items.forEach((item, i) => {
          console.log(
            chalk.cyan(`  [${i + 1}] ${item.name}`) +
            chalk.dim(` — $${item.price} USD → +${item.credits} credits`) +
            '\n      ' + chalk.dim(item.description)
          );
        });
        console.log();
        if (!catalog.sandbox_configured) {
          console.log(chalk.yellow('  ⚠  Mock mode: set PAYPAL_CLIENT_ID + PAYPAL_SECRET for real sandbox payments.\n'));
        } else {
          console.log(chalk.green('  ✓  PayPal sandbox credentials detected — real payments active.\n'));
        }
      }

      const itemChoices = catalog.items.map((i) => i.id);
      const itemLabels  = catalog.items.map((i) => `${i.name} ($${i.price}) — ${i.description}`);

      emitPrompt({
        type: 'select', step: 2, of: 5, field: 'item_id',
        message: 'Choose an item to purchase',
        choices: itemChoices,
        choice_labels: itemLabels,
        default: itemChoices[0],
        resumable: true,
        meta: { catalog: catalog.items },
      });
      const itemId = await agentSelect({
        message: 'Choose an item to purchase',
        step: 2, of: 5, field: 'item_id',
        choices: itemChoices,
        options: catalog.items.map((i) => ({ value: i.id, label: `${i.name} ($${i.price}) — ${i.description}` })),
        initialValue: itemChoices[0],
      });
      if (!itemId) { cancel('Cancelled'); return; }

      const selectedItem = catalog.items.find((i) => i.id === itemId);
      await state.setStep('step_2', { item_id: itemId, item_name: selectedItem?.name });

      // ── Step 3: Confirm purchase ─────────────────────────────────────────
      const summary = `${selectedItem?.name} — $${selectedItem?.price} USD → +${selectedItem?.credits} credits`;
      emitConfirm('purchase_item', 'low', true);
      emitPrompt({
        type: 'confirm', step: 3, of: 5, field: 'confirm_purchase',
        message: `Confirm purchase: ${summary}?`,
        default: true, resumable: true,
      });
      const confirmed = await agentConfirm({
        message: `Confirm purchase: ${summary}?`,
        step: 3, of: 5, field: 'confirm_purchase',
        initialValue: true,
      });
      if (!confirmed) { cancel('Purchase cancelled'); return; }
      await state.setStep('step_3', { confirmed: true });

      // ── Step 4: Create PayPal order ──────────────────────────────────────
      const createSpinner = getSpinner('Creating PayPal order...').start();
      let order;
      try {
        order = await api('POST', '/checkout/create', {
          player_id: player.player_id,
          item_id: itemId,
        });
        createSpinner.succeed(`Order created: ${order.order_id} (${order.mode} mode)`);
      } catch (e) {
        createSpinner.fail('Failed to create order');
        emitError('ORDER_CREATE_FAILED', e.message, false);
        return;
      }

      emitEvent({
        event: 'order_created',
        order_id: order.order_id,
        mode: order.mode,
        item: order.item,
        approve_url: order.approve_url,
        next_step: order.next_step,
      });

      if (!agent) {
        console.log(chalk.bold('\n  Order Details:'));
        console.log(`  Order ID:   ${chalk.cyan(order.order_id)}`);
        console.log(`  Mode:       ${order.mode === 'real' ? chalk.green('PayPal Sandbox') : chalk.yellow('Mock')}`);
        if (order.mode === 'real') {
          console.log(`  Approve at: ${chalk.underline(order.approve_url)}`);
          console.log(chalk.dim('\n  (In a real flow, the user would approve at the URL above)\n'));
        }
      }
      await state.setStep('step_4', { order_id: order.order_id, mode: order.mode });

      // ── Step 5: Capture the order ────────────────────────────────────────
      // In real mode, prompt agent/user to confirm after approval step
      if (order.mode === 'real') {
        emitPrompt({
          type: 'confirm', step: 5, of: 5, field: 'capture_now',
          message: `Order approved? Capture payment now?`,
          default: true, resumable: true,
          meta: { approve_url: order.approve_url, order_id: order.order_id },
        });
        const captureNow = await agentConfirm({
          message: 'Order approved? Capture payment now?',
          step: 5, of: 5, field: 'capture_now', initialValue: true,
        });
        if (!captureNow) { cancel('Capture skipped'); return; }
      }

      const captureSpinner = getSpinner('Capturing payment...').start();
      let capture;
      try {
        capture = await api('POST', '/checkout/capture', {
          player_id: player.player_id,
          order_id: order.order_id,
        });
        captureSpinner.succeed(`Payment captured! +${capture.credits_awarded} credits`);
      } catch (e) {
        captureSpinner.fail('Capture failed');
        emitError('ORDER_CAPTURE_FAILED', e.message, true);
        return;
      }

      emitEvent({
        event: 'order_captured',
        order_id: order.order_id,
        mode: capture.mode,
        item: capture.item,
        credits_awarded: capture.credits_awarded,
        credits_total: capture.credits,
      });

      if (!agent) {
        console.log(chalk.bold.green(`\n  ✓ ${capture.message}`));
        console.log(chalk.dim(`  New balance: ${capture.credits} credits\n`));
      }

      await state.complete();
      if (!agent) outro(chalk.bold.green('Checkout complete!'));

      // ── Auto-report to leaderboard (real mode only) ─────────────────────────
      // Mock orders don't count — attendees must use real PayPal sandbox credentials
      if (capture.mode === 'real' || order.mode === 'real') {
        try {
          const cfg = readConfigFile();
          const attendeeName = process.env.WORKSHOP_NAME || cfg.workshop_name;
          if (attendeeName) {
            const leaderboardUrl = getLeaderboardUrl();
            await fetch(`${leaderboardUrl}/api/checkin`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: attendeeName, task: 'quest_checkout', source: 'cli' }),
            });
            emitEvent({ event: 'leaderboard_updated', task: 'quest_checkout', name: attendeeName });
          }
        } catch {
          // Leaderboard not running — silently skip
        }
      } else {
        emitEvent({ event: 'mock_mode_notice', message: 'quest_checkout bonus requires real PayPal credentials. Set PAYPAL_CLIENT_ID + PAYPAL_SECRET on the quest server.' });
        if (!agent) {
          console.log(chalk.yellow('\n  ⚠  This was a mock payment — Full Checkout bonus (+15 pts) requires real PayPal sandbox credentials.\n  Start the quest server with: PAYPAL_CLIENT_ID=<id> PAYPAL_SECRET=<secret> node server.js\n'));
        }
      }

      emitComplete(
        [`receipt-${order.order_id}.json`],
        ['node cli/src/index.js quest:play', 'node cli/src/index.js quest:checkout']
      );
    });
}

module.exports = { questCheckout };
