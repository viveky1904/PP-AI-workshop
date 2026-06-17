# 🛠️ Agentic CLI Workshop
### AI Engineer SF · 2 Hours

> **Prerequisites:** Node.js 20+, a terminal, and this repo cloned.
> Clone: `git clone https://github.com/paypal/cli-workshop && cd cli-workshop`
> Install: `npm install`

---

## Section 01 · Agentic-Optimized CLI Tools (35 min)

### The three patterns you'll implement

| Pattern | What it does | Files |
|---------|-------------|-------|
| Dual output | Emit JSON on stderr alongside human-readable stdout | `cli/src/utils/agent.js` |
| Resumable state | Persist step results so flows survive interruption | `cli/src/utils/agent.js` — `FlowState` |
| Explicit signals | Typed events for every state transition | `cli/src/utils/agent.js` — `emitEvent()` |

### Hands-on Exercise — instrument `sandwich:order`

The exercise CLI is a deliberately broken, non-agent-friendly command.
Your job is to fix it by completing 4 TODOs.

**Step 1 — Run the broken version**
```bash
node cli/src/index.js sandwich:order
# Works fine for humans! Now try with an agent:
WORKSHOP_AGENT_MODE=1 node cli/src/index.js sandwich:order
# ^ It hangs. No stderr events = agent can't respond to prompts.
```

**Step 2 — Open the exercise file**
```
cli/src/commands/workshop/exercise.js
```
Find the four TODOs and implement each one using the utilities in `cli/src/utils/agent.js`.

**TODO-1: Add `emitPrompt()` before each prompt**
```js
// Before every prompt() call, add:
emitPrompt({
  type: 'select',      // 'select' | 'input' | 'confirm' | 'multiselect'
  step: 1,             // current step
  of: 4,               // total steps
  field: 'bread',      // machine-readable key
  message: 'Choose your bread',
  choices: BREADS,     // valid choices for select
  default: 'sourdough',
  resumable: true,
});
```

**TODO-2: Add agent detection + NoopSpinner**
```js
const { isAgent, getSpinner } = require('../../utils/agent');
const agent = isAgent();
// Replace: const spinner = ora('...')
// With:    const spinner = getSpinner('...')
```

**TODO-3: Add FlowState persistence**
```js
const { FlowState } = require('../../utils/agent');
const state = new FlowState('sandwich-order');
await state.init();

// After each step answer:
await state.setStep('step_1', { bread });

// On success:
await state.complete();
```

**TODO-4: Add `emitComplete()` on success**
```js
emitComplete(['order-confirmation.json'], ['node cli/src/index.js quest:play']);
```

**Step 3 — Verify your solution with the eval harness**
```bash
node evals/sandwich-order.eval.js
# Should show: 7 passed, 0 failed
```

**Step 4 — Compare with the reference solution**
```bash
node cli/src/index.js sandwich:order-solution
WORKSHOP_AGENT_MODE=1 node cli/src/index.js sandwich:order-solution
```

---

## Section 02 · Eval & Accessibility (30 min)

### Run the eval suite
```bash
node evals/sandwich-order.eval.js
```

### CLI Accessibility Score — score your own CLI

Open `evals/sandwich-order.eval.js` and read the test cases.
Each test corresponds to one dimension of the accessibility rubric:

| Dimension | Points | Test |
|-----------|--------|------|
| Structured output | 25 | `emits prompt events on stderr` |
| Explicit signals | 20 | `emits a flow_complete event` |
| Timeout safety | 15 | `use-defaults completes without hanging` |
| Agent detection | 15 | `broken: hangs without instrumentation` |
| ANSI hygiene | 15 | All JSON events are valid (strip-ansi applied) |
| Docs | 10 | This WORKSHOP.md 😄 |

### The accessibility lens

Agents are like a new kind of user with different constraints.
The design principles from web accessibility map almost exactly:

| Web a11y principle | CLI equivalent |
|-------------------|----------------|
| Semantic HTML for screen readers | Structured stderr for agent parsers |
| Keyboard-only navigation | No-stdin / structured input flows |
| Progressive disclosure (no overwhelming forms) | Step-by-step with state persistence |
| Clear error messages + recovery | `{ event: 'error', recoverable: true }` |
| No time-trapped interactions | `withTimeout()` on every prompt |

---

## Section 03 · Build Live — PayPal Quest + Leaderboard (45 min)

### 3.1 — Scaffold the game

```bash
# Human:
node cli/src/index.js quest:scaffold

# Agent (set WORKSHOP_AGENT_MODE=1 to see the stderr event stream):
WORKSHOP_AGENT_MODE=1 node cli/src/index.js quest:scaffold 2>&1
```

Start the game server:
```bash
cd quest && npm install && node server.js
# → http://localhost:3001
```

Test it works:
```bash
curl -X POST http://localhost:3001/join -H "Content-Type: application/json" -d '{"name":"Alice"}'
curl http://localhost:3001/question
curl -X POST http://localhost:3001/answer -H "Content-Type: application/json" \
  -d '{"player_id":"<id from join>","answer":"1998"}'
```

### 3.2 — Scaffold the leaderboard

```bash
node cli/src/index.js quest:leaderboard
cd leaderboard && npm install && node server.js
# → Open http://localhost:3002 in your browser (big screen!)
```

### 3.3 — Play a round

```bash
# Human-driven:
node cli/src/index.js quest:play

# Agent-driven (Claude Code or with WORKSHOP_AGENT_MODE):
WORKSHOP_AGENT_MODE=1 node cli/src/index.js quest:play 2>events.jsonl
cat events.jsonl   # see the full agent event stream
```

### 3.4 — Stretch goal: Real PayPal Sandbox payments

1. Create a sandbox app at https://developer.paypal.com/dashboard
2. Copy your Client ID and Secret
3. Set environment variables:
   ```bash
   export PAYPAL_CLIENT_ID=your-client-id
   export PAYPAL_SECRET=your-secret
   ```
4. When buying a power-up, pass `use_real_paypal: true`:
   ```bash
   curl -X POST http://localhost:3001/powerup \
     -H "Content-Type: application/json" \
     -d '{"player_id":"<id>","use_real_paypal":true}'
   ```
5. The game server will return a PayPal Orders API response with a real order ID.
6. Capture the order: https://developer.paypal.com/docs/api/orders/v2/#orders_capture

---

## Troubleshooting

**CLI hangs when I test with WORKSHOP_AGENT_MODE=1**
→ You haven't added `emitPrompt()` before your prompts yet. The agent sim waits for a JSON event on stderr. Without it, it doesn't know a prompt is waiting.

**State file not found on resume**
→ State files live in `~/.paypal-workshop/state/`. Check: `ls ~/.paypal-workshop/state/`

**Quest service connection refused**
→ Make sure you ran `cd quest && node server.js` first. The leaderboard proxies to port 3001.

**eval suite shows 'broken: hangs' as FAIL**
→ That test is expected to fail when you've already completed TODO-1. It proves the broken version hangs. Once you fix it, the broken test will pass (it should hang) and all solution tests should also pass.

---

## Resources

| Resource | URL |
|----------|-----|
| Workshop repo | github.com/paypal/cli-workshop |
| agent.js utilities | `cli/src/utils/agent.js` |
| CliAgentSim | `cli/src/utils/cli-agent-sim.js` |
| PayPal Orders API | https://developer.paypal.com/docs/api/orders/v2/ |
| PayPal Sandbox | https://developer.paypal.com/dashboard |
| PayPal RulesHub | github.com/paypal/ruleshub |

---

## Live Leaderboard — Workshop Progress Board

The leaderboard has two views switchable by tab:

**Workshop Progress** — shows every attendee, their completed tasks (TODO-1–4, evals, quest commands), score, and a progress bar.

**PayPal Quest** — shows game players and live credit scores.

### Start the leaderboard
```bash
cd leaderboard && npm install && node server.js
# → Open http://localhost:3002
```

### Check in automatically (eval harness)
```bash
WORKSHOP_NAME="Your Name" node evals/sandwich-order.eval.js
# Passing tests auto-report TODO-1 through TODO-4 + eval_pass to the leaderboard
```

### Check in manually
```bash
# Interactive:
node cli/src/index.js workshop:checkin

# Direct (non-interactive):
node cli/src/index.js workshop:checkin --name "Your Name" --task todo_1
node cli/src/index.js workshop:checkin --name "Your Name" --task quest_scaffold
```

### Task IDs
| ID | Points | When |
|----|--------|------|
| `todo_1` | 10 | Added emitPrompt() to exercise |
| `todo_2` | 10 | Added isAgent() + NoopSpinner |
| `todo_3` | 15 | Added FlowState persistence |
| `todo_4` | 10 | Added emitComplete() on success |
| `eval_pass` | 25 | All 7 evals pass |
| `quest_scaffold` | 10 | quest:scaffold completed |
| `quest_leaderboard` | 10 | quest:leaderboard completed |
| `quest_play` | 10 | quest:play completed |

**Max score: 100 pts**
