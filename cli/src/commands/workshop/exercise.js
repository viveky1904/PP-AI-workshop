'use strict';

/**
 * workshop:exercise — sandwich:order
 *
 * This is the STARTING STATE for the hands-on exercise.
 * It's a deliberately non-agent-friendly CLI that attendees will fix.
 *
 * PROBLEMS TO FIX (each marked with a TODO):
 *   TODO-1  Add emitPrompt() before each prompt  → dual-rendering contract
 *   TODO-2  Add isAgent() / NoopSpinner          → agent detection
 *   TODO-3  Add FlowState persistence            → resumable state machine
 *   TODO-4  Add emitComplete() on success        → explicit signals
 *
 * Run the broken version:
 *   node src/index.js sandwich:order
 *
 * Test with the agent sim (will hang on TODO-1):
 *   WORKSHOP_AGENT_MODE=1 node src/index.js sandwich:order
 *
 * See the solution: src/commands/workshop/exercise-solution.js
 */

const { select, confirm, intro, outro, cancel } = require('@clack/prompts');
const chalk = require('chalk');
const { isAgent, emitPrompt, emitConfirm, emitComplete, getSpinner, FlowState } = require('../../utils/agent');

const BREADS   = ['sourdough', 'whole-wheat', 'ciabatta', 'gluten-free'];
const FILLINGS = ['turkey', 'ham', 'veggie', 'tuna', 'chicken-pesto'];
const EXTRAS   = ['extra-cheese', 'avocado', 'jalapeños', 'sun-dried-tomatoes'];
const SIZES    = ['6-inch', 'footlong'];

async function sandwichOrder(program) {
  program
    .command('sandwich:order')
    .description('Order a custom sandwich (exercise — needs agent instrumentation)')
    .action(async () => {
      intro(chalk.bold('🥪  Sandwich Order'));

      // TODO-2: agent detection
      const agent = isAgent();

      // TODO-3: resumable state
      const state = new FlowState('sandwich-order');
      await state.init();

      // STEP 1 — bread
      // TODO-1: emit prompt event so agent knows what to answer
      emitPrompt({ type: 'select', step: 1, of: 4, field: 'bread',
        message: 'Choose your bread', choices: BREADS, default: 'sourdough', resumable: true });
      const bread = await select({
        message: 'Choose your bread',
        options: BREADS.map((b) => ({ value: b, label: b })),
      });
      if (!bread) { cancel('Order cancelled'); return; }
      await state.setStep('step_1', { bread });

      // STEP 2 — filling
      emitPrompt({ type: 'select', step: 2, of: 4, field: 'filling',
        message: 'Choose your filling', choices: FILLINGS, default: 'turkey', resumable: true });
      const filling = await select({
        message: 'Choose your filling',
        options: FILLINGS.map((f) => ({ value: f, label: f })),
      });
      if (!filling) { cancel('Order cancelled'); return; }
      await state.setStep('step_2', { filling });

      // STEP 3 — size
      emitPrompt({ type: 'select', step: 3, of: 4, field: 'size',
        message: 'Choose your size', choices: SIZES, default: '6-inch', resumable: true });
      const size = await select({
        message: 'Choose your size',
        options: SIZES.map((s) => ({ value: s, label: s })),
      });
      if (!size) { cancel('Order cancelled'); return; }
      await state.setStep('step_3', { size });

      // STEP 4 — confirm order
      const summary = `${size} ${bread} with ${filling}`;
      emitConfirm('place_sandwich_order', 'low', true);
      emitPrompt({ type: 'confirm', step: 4, of: 4, field: 'confirm_order',
        message: `Place order: ${summary}?`, default: true, resumable: true });
      const ok = await confirm({ message: `Place order: ${summary}?` });
      if (!ok) { cancel('Order cancelled'); return; }

      // TODO-2: NoopSpinner — no ANSI animation noise for agents
      const spinner = getSpinner('Sending your order to the kitchen...').start();
      await new Promise((r) => setTimeout(r, 1200));
      spinner.succeed('Order placed!');

      const orderId = Math.floor(Math.random() * 9000 + 1000);
      if (!agent) outro(chalk.green(`✓ Order #${orderId} confirmed: ${summary}`));

      // TODO-4: tell the agent the flow is done and what to do next
      emitComplete([`order-${orderId}.json`], ['node cli/src/index.js quest:play']);
      await state.complete();
    });
}

module.exports = { sandwichOrder };
