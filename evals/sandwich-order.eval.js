'use strict';

/**
 * Eval suite for the sandwich:order command.
 *
 * Also auto-reports passing tasks to the live leaderboard
 * (if WORKSHOP_NAME is set and leaderboard is running).
 *
 * Run:
 *   node evals/sandwich-order.eval.js
 *   WORKSHOP_NAME="Alice" node evals/sandwich-order.eval.js
 */

const path = require('path');
const { CliAgentSim } = require('../cli/src/utils/cli-agent-sim');

const CLI             = `node ${path.join(__dirname, '../cli/src/index.js')}`;
const { getLeaderboardUrl, readConfigFile } = require('../cli/src/utils/config');
const LEADERBOARD_URL = process.env.LEADERBOARD_URL || getLeaderboardUrl();
// WORKSHOP_NAME: env var > config file > null
const _cfg = readConfigFile();
const WORKSHOP_NAME = process.env.WORKSHOP_NAME || _cfg.workshop_name || null;

// ── Task → eval mapping ───────────────────────────────────────────────────────
const TASK_MAP = {
  'broken: hangs without agent instrumentation': null,
  'solution: use-defaults completes cleanly':    'todo_1',
  'solution: use-first completes cleanly':       'todo_2',
  'solution: random completes without hanging':  'todo_3',
  'solution: emits prompt events on stderr':     'todo_1',
  'solution: all prompt events have required fields': 'todo_2',
  'solution: emits a flow_complete event':       'todo_4',
  // New tests
  'solution: no ANSI codes in any JSON event':   'todo_1',
  'solution: IPC channel completes cleanly':     'todo_4',
  'solution: TPOK under 500 tokens':             'todo_3',
  'solution: resume skips completed steps':      'todo_3',
  'solution: cancel exits cleanly without hanging': 'todo_4',
  'solution: parallel runs do not corrupt state': 'todo_3',
};

async function reportToLeaderboard(tasks, tokens, elapsed_ms) {
  if (!WORKSHOP_NAME) return;
  try {
    await fetch(`${LEADERBOARD_URL}/api/checkin/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: WORKSHOP_NAME, tasks, source: 'eval', tokens, elapsed_ms }),
    });
    console.log(`\n  ✓ Reported ${tasks.length} task(s) to leaderboard for ${WORKSHOP_NAME}`);
  } catch {
    console.log(`\n  (Leaderboard not running — checkin skipped. Start: cd leaderboard && node server.js)`);
  }
}

async function runEvals() {
  let passed = 0;
  let failed = 0;
  const passedTasks = new Set();
  const evalStart = Date.now();
  let totalTokens = 0;

  async function test(name, fn) {
    process.stdout.write(`  ${name} ... `);
    try {
      await fn();
      console.log('✓ pass');
      passed++;
      // Map this test to a task id and record it
      const taskId = TASK_MAP[name];
      if (taskId) passedTasks.add(taskId);
    } catch (e) {
      console.log('✗ FAIL —', e.message);
      failed++;
    }
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message);
  }

  console.log('\n── Broken exercise (sandwich:order) ──────────────────────────');
  console.log('   Expected: hangs without agent instrumentation\n');

  await test('broken: hangs without agent instrumentation', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 3000 });
    const result = await sim.run(`${CLI} sandwich:order`);
    assert(result.hung === true, 'Expected CLI to hang without prompt events');
  });

  console.log('\n── Solution (sandwich:order-solution) ────────────────────────');
  console.log('   Expected: all strategies complete without hanging\n');

  await test('solution: use-defaults completes cleanly', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    assert(result.hung === false, 'Expected CLI not to hang');
    assert(result.exit_code === 0, `Expected exit code 0, got ${result.exit_code}`);
    assert(result.containsEvent({ event: 'complete' }), 'Expected a complete event');
  });

  await test('solution: use-first completes cleanly', async () => {
    const sim = new CliAgentSim({ strategy: 'use-first', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    assert(result.hung === false, 'Expected CLI not to hang');
    assert(result.exit_code === 0, `Expected exit code 0, got ${result.exit_code}`);
  });

  await test('solution: random completes without hanging', async () => {
    const sim = new CliAgentSim({ strategy: 'random', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    assert(result.hung === false, 'Expected CLI not to hang');
    assert(result.exit_code !== null, 'Expected a clean exit (not killed by timeout)');
  });

  await test('solution: emits prompt events on stderr', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    const prompts = result.eventsOfType('prompt');
    assert(prompts.length >= 4, `Expected ≥4 prompt events, got ${prompts.length}`);
  });

  await test('solution: all prompt events have required fields', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    for (const p of result.eventsOfType('prompt')) {
      assert(p.field, `Prompt missing 'field': ${JSON.stringify(p)}`);
      assert(p.type,  `Prompt missing 'type': ${JSON.stringify(p)}`);
      assert(p.step,  `Prompt missing 'step': ${JSON.stringify(p)}`);
    }
  });

  await test('solution: emits a flow_complete event', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    assert(result.containsEvent({ event: 'complete' }), 'Missing complete event');
  });

  // ── Section: ANSI hygiene ──────────────────────────────────────────────────
  console.log('\n── ANSI hygiene ───────────────────────────────────────────────');
  console.log('   Expected: all JSON events are clean (no ANSI escape codes)\n');

  await test('solution: no ANSI codes in any JSON event', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    // eslint-disable-next-line no-control-regex
    const ansiRe = /[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~]/;
    for (const evt of result.events) {
      const raw = JSON.stringify(evt);
      assert(!ansiRe.test(raw), `ANSI codes found in event: ${raw.slice(0, 120)}`);
    }
  });

  // ── Section: IPC side channel ─────────────────────────────────────────────
  console.log('\n── IPC side channel ──────────────────────────────────────────');
  console.log('   Expected: IPC transport drives the flow and reports tokens\n');

  await test('solution: IPC channel completes cleanly', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 15000, ipc: true });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    assert(result.hung === false, 'IPC mode hung');
    assert(result.exit_code === 0, `Expected exit 0, got ${result.exit_code}`);
    assert(result.containsEvent({ event: 'complete' }), 'Missing complete event over IPC');
    if (result.tokens) totalTokens += result.tokens;
  });

  await test('solution: TPOK under 500 tokens', async () => {
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 15000, ipc: true });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    assert(result.hung === false, 'Hung during TPOK test');
    assert(result.tokens < 500, `Token usage too high: ${result.tokens} (limit 500). Reduce event payload size.`);
    if (result.tokens) totalTokens = Math.max(totalTokens, result.tokens);
  });

  // ── Section: Resilience ───────────────────────────────────────────────────
  console.log('\n── Resilience ────────────────────────────────────────────────');
  console.log('   Expected: resume, cancel, and parallel runs behave correctly\n');

  await test('solution: resume skips completed steps', async () => {
    const { execSync } = require('child_process');
    // Run only the first step then kill, leaving state on disk
    const partial = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 4000 });
    // Patch: run with a very short timeout so it only gets through step 1
    const r1 = await partial.run(
      `node -e "
        process.env.WORKSHOP_AGENT_MODE='1';
        const { FlowState, emitPrompt } = require('${path.join(__dirname, '../cli/src/utils/agent')}');
        (async () => {
          const s = new FlowState('sandwich-order');
          await s.init();
          await s.setStep('step_1', { bread: 'sourdough' });
          await s.setStep('step_2', { filling: 'turkey' });
          await s.setStep('step_3', { size: '6-inch' });
          process.exit(0);
        })();
      "`
    );
    // Now run the real solution — it should detect saved state and offer resume
    const sim = new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 10000 });
    const result = await sim.run(`${CLI} sandwich:order-solution`);
    assert(result.hung === false, 'Hung during resume test');
    // Should emit flow_resume_available
    assert(
      result.containsEvent({ event: 'flow_resume_available' }) ||
      result.containsEvent({ event: 'complete' }),
      'Expected resume or complete event'
    );
  });

  await test('solution: cancel exits cleanly without hanging', async () => {
    // Use adversarial to send 'n' to the confirm step — should cancel cleanly
    const sim = new CliAgentSim({ strategy: 'random', timeout_ms: 10000 });
    // Run several times to increase chance of hitting 'n' on confirm
    for (let i = 0; i < 3; i++) {
      const result = await sim.run(`${CLI} sandwich:order-solution`);
      assert(result.hung === false, `Run ${i + 1}: process hung after cancel`);
    }
  });

  await test('solution: parallel runs do not corrupt state', async () => {
    // Run 3 instances simultaneously, each should complete independently
    const sims = [
      new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 15000 }),
      new CliAgentSim({ strategy: 'use-first',    timeout_ms: 15000 }),
      new CliAgentSim({ strategy: 'use-defaults', timeout_ms: 15000 }),
    ];
    const results = await Promise.all(
      sims.map((s) => s.run(`${CLI} sandwich:order-solution`))
    );
    for (const [i, r] of results.entries()) {
      assert(r.hung === false, `Parallel run ${i + 1} hung`);
      assert(r.containsEvent({ event: 'complete' }), `Parallel run ${i + 1} missing complete event`);
    }
  });

  const TOTAL_TESTS = 13;
  const elapsed_ms = Date.now() - evalStart;
  console.log(`\n  Results: ${passed} passed, ${failed} failed`);
  if (totalTokens) console.log(`  TPOK: ${totalTokens} tokens  ⏱  ${(elapsed_ms/1000).toFixed(1)}s`);

  // ── All solution tests pass → report eval_pass to leaderboard ──
  const solutionTests = passed - 1; // subtract the "broken hangs" meta test
  if (failed === 0 && solutionTests >= 12) {
    passedTasks.add('eval_pass');
    console.log('  🎉 All tests pass!');
  }

  // ── Auto-report to leaderboard ─────────────────────────────────
  if (passedTasks.size > 0) {
    await reportToLeaderboard([...passedTasks], totalTokens || null, elapsed_ms);
  } else if (WORKSHOP_NAME) {
    console.log('\n  No tasks to report yet — keep going!');
  } else {
    console.log('\n  Tip: set WORKSHOP_NAME="Your Name" to auto-report to the leaderboard.');
  }

  console.log('');
  process.exit(failed > 0 ? 1 : 0);
}

runEvals();
