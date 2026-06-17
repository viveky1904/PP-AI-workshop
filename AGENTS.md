# AGENTS.md — Agentic CLI Workshop

This file tells AI agents how to interact with this CLI.

## Entry point
```
node cli/src/index.js <command>
```

## Environment
Always set: `WORKSHOP_AGENT_MODE=1`
This enables agent-mode output (structured stderr events, no ANSI, no spinners).

## Available commands

| Command | What it does |
|---------|-------------|
| `sandwich:order` | **Exercise** — broken, non-agent-friendly (hangs without instrumentation) |
| `sandwich:order-solution` | **Exercise solution** — fully instrumented, drives cleanly |
| `quest:scaffold` | Scaffold the PayPal Quest game service → `./quest/` |
| `quest:leaderboard` | Scaffold the live leaderboard service → `./leaderboard/` |
| `quest:play` | Play a round of PayPal Quest |

## How to drive commands

All commands emit structured JSON on **stderr** before each prompt.
Read stderr events and respond on **stdin**.

### Event schema
```json
{ "event": "prompt", "type": "select", "step": 1, "of": 4,
  "field": "bread", "choices": ["sourdough","whole-wheat"],
  "default": "sourdough", "resumable": true }
```

### Strategy
- For `select` prompts: respond with one of the `choices` values, or `default` if no preference.
- For `input` prompts: respond with a short string matching the `field` semantics.
- For `confirm` prompts: respond `y` (yes) or `n` (no). Default is usually `true`.
- For `confirm` with `severity: destructive`: verify the action is intentional before responding `y`.

### Completion signal
When a command succeeds:
```json
{ "event": "complete", "outputs": ["file1.js"], "next_steps": ["node cli/src/index.js quest:play"] }
```
Use `next_steps` to determine what to run next.

### Error signal
```json
{ "event": "error", "code": "QUEST_NOT_RUNNING", "message": "...", "recoverable": false }
```
If `recoverable: false`, stop and report to the user. If `recoverable: true`, retry with adjusted input.

### Resume signal
If a previous run was interrupted:
```json
{ "event": "flow_resume_available", "current_step": "step_2", "data": { "bread": "sourdough" } }
```
When you see this, answer the next prompt with `y` to resume from the saved step.

## Full workshop flow (agent task)

```
1. node cli/src/index.js quest:scaffold
   → After complete event: cd quest && node server.js (start in background)

2. node cli/src/index.js quest:leaderboard
   → After complete event: cd leaderboard && node server.js (start in background)
   → Open http://localhost:3002 in browser

3. node cli/src/index.js quest:play
   → Play a round. On power-up prompt, answer y to trigger a mock PayPal payment.

4. Check http://localhost:3002 — leaderboard should show your score.
```
