# PayPal CLI Workshop
### AI Engineer SF · Agentic-Optimized CLI Tools

A hands-on workshop repo. Build CLI tools that agents can actually drive.

## Quick start

```bash
npm install
node cli/src/index.js --help
```

## Workshop guide → [WORKSHOP.md](./WORKSHOP.md)

## Structure

```
paypal-cli-workshop/
├── cli/
│   └── src/
│       ├── index.js                          ← CLI entry point
│       ├── utils/
│       │   ├── agent.js                      ← Pattern library (isAgent, emitEvent, FlowState)
│       │   └── cli-agent-sim.js              ← Eval harness
│       └── commands/
│           ├── workshop/
│           │   ├── exercise.js               ← Broken command (TODOs)
│           │   └── exercise-solution.js      ← Reference solution
│           └── quest/
│               ├── scaffold.js               ← quest:scaffold
│               ├── leaderboard.js            ← quest:leaderboard
│               └── play.js                   ← quest:play
├── evals/
│   └── sandwich-order.eval.js               ← Eval suite
├── WORKSHOP.md                               ← Step-by-step guide
└── AGENTS.md                                 ← Agent driving instructions
```

## Commands

| Command | Section | Description |
|---------|---------|-------------|
| `sandwich:order` | 01 Exercise | Broken CLI — needs agent instrumentation |
| `sandwich:order-solution` | 01 Solution | Fully instrumented reference |
| `quest:scaffold` | 03 Demo | Scaffold PayPal Quest game |
| `quest:leaderboard` | 03 Demo | Scaffold live leaderboard |
| `quest:play` | 03 Demo | Play a round (agent-driven) |

## Test with an agent

```bash
WORKSHOP_AGENT_MODE=1 node cli/src/index.js sandwich:order-solution
# Watch stderr for the JSON event stream
```

## Run evals

```bash
node evals/sandwich-order.eval.js
```
