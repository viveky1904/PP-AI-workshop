'use strict';

/**
 * sandwich:order-solution — fully instrumented solution
 * Compare with exercise.js to see all 4 TODO completions.
 *
 * Run (human):  node src/index.js sandwich:order-solution
 * Run (agent):  WORKSHOP_AGENT_MODE=1 node src/index.js sandwich:order-solution
 */

const chalk  = require('chalk');
const { isAgent, emitConfirm, emitComplete, getSpinner, FlowState, emitEvent } = require('../../utils/agent');
const { agentSelect, agentText, agentConfirm } = require('../../utils/prompt');

// NOTE: @clack/prompts is required lazily inside the action to avoid terminal
// pollution when running as a subprocess (TTY raw-mode leak via /dev/tty).

const BREADS   = ['sourdough', 'whole-wheat', 'ciabatta', 'gluten-free'];
const FILLINGS = ['turkey', 'ham', 'veggie', 'tuna', 'chicken-pesto'];
const SIZES    = ['6-inch', 'footlong'];

async function sandwichOrderSolution(program) {
  program
    .command('sandwich:order-solution')
    .description('Order a sandwich — SOLUTION with full agent instrumentation')
    .action(async () => {
      const agent = isAgent();

      // Load @clack lazily — avoids TTY hooks when running as a piped subprocess
      const { intro, outro, cancel } = agent
        ? { intro: () => {}, outro: () => {}, cancel: () => {} }
        : require('@clack/prompts');

      // TODO-3: resumable state
      const state = new FlowState('sandwich-order');
      const existing = await state.load();
      if (existing?.current_step) {
        emitEvent({ event: 'flow_resume_available', flow_name: 'sandwich-order',
          current_step: existing.current_step, data: existing.data });
        const resume = await agentConfirm({ message: 'Resume order from last step?',
          step: 0, of: 4, field: 'resume', initialValue: true });
        if (!resume) await state.init();
      } else {
        await state.init();
      }

      if (!agent) intro(chalk.bold('🥪  Sandwich Order (Solution)'));

      // STEP 1 — bread (TODO-1 + TODO-3)
      let bread = state.get('bread');
      if (!bread) {
        bread = await agentSelect({ message: 'Choose your bread', step: 1, of: 4,
          field: 'bread', choices: BREADS, initialValue: 'sourdough',
          options: BREADS.map((b) => ({ value: b, label: b })) });
        if (!bread) { cancel('Order cancelled'); return; }
        await state.setStep('step_1', { bread });
      }

      // STEP 2 — filling
      let filling = state.get('filling');
      if (!filling) {
        filling = await agentSelect({ message: 'Choose your filling', step: 2, of: 4,
          field: 'filling', choices: FILLINGS, initialValue: 'turkey',
          options: FILLINGS.map((f) => ({ value: f, label: f })) });
        if (!filling) { cancel('Order cancelled'); return; }
        await state.setStep('step_2', { filling });
      }

      // STEP 3 — size
      let size = state.get('size');
      if (!size) {
        size = await agentSelect({ message: 'Choose your size', step: 3, of: 4,
          field: 'size', choices: SIZES, initialValue: '6-inch',
          options: SIZES.map((s) => ({ value: s, label: s })) });
        if (!size) { cancel('Order cancelled'); return; }
        await state.setStep('step_3', { size });
      }

      // STEP 4 — confirm (TODO-1 + guardrail)
      const summary = `${size} ${bread} with ${filling}`;
      emitConfirm('place_sandwich_order', 'low', true);
      const ok = await agentConfirm({ message: `Place order: ${summary}?`,
        step: 4, of: 4, field: 'confirm_order', initialValue: true });
      if (!ok) { cancel('Order cancelled'); return; }

      // TODO-2: NoopSpinner in agent mode
      const spinner = getSpinner('Sending your order to the kitchen...').start();
      await new Promise((r) => setTimeout(r, 600));
      spinner.succeed('Order placed!');

      const orderId = Math.floor(Math.random() * 9000 + 1000);
      const outputFile = `order-${orderId}.json`;

      if (!agent) outro(chalk.green(`✓ Order #${orderId} confirmed: ${summary}`));

      // TODO-4: completion signal
      emitComplete([outputFile], ['node src/index.js quest:play', 'node src/index.js quest:scaffold']);
      await state.complete([outputFile]);
    });
}

module.exports = { sandwichOrderSolution };
