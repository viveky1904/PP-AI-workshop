#!/usr/bin/env node
'use strict';

const { Command } = require('commander');
const { sandwichOrder }         = require('./commands/workshop/exercise');
const { sandwichOrderSolution } = require('./commands/workshop/exercise-solution');
const { workshopConfig }        = require('./commands/workshop/config');
const { workshopCheckin }       = require('./commands/workshop/checkin');
const { questScaffold }         = require('./commands/quest/scaffold');
const { questLeaderboard }      = require('./commands/quest/leaderboard');
const { questPlay }             = require('./commands/quest/play');
const { questCheckout }         = require('./commands/quest/checkout');
const { paypalCheckout }        = require('./commands/quest/checkout-exercise');
const { paypalCheckoutSolution }= require('./commands/quest/checkout-solution');

const program = new Command();

program
  .name('workshop')
  .description('AI Engineer SF — Agentic CLI Workshop')
  .version('1.0.0');

// ── Workshop setup ────────────────────────────────────────────
workshopConfig(program);
workshopCheckin(program);

// ── Exercise ──────────────────────────────────────────────────
sandwichOrder(program);
sandwichOrderSolution(program);

// ── Quest demo ────────────────────────────────────────────────
questScaffold(program);
questLeaderboard(program);
questPlay(program);
questCheckout(program);
paypalCheckout(program);
paypalCheckoutSolution(program);

program.parseAsync(process.argv)
  .then(() => {
    // Always exit explicitly — open handles (IPC sockets, readline) would otherwise
    // keep the process alive after the command finishes.
    process.exit(0);
  })
  .catch((err) => {
    const { emitError } = require('./utils/agent');
    emitError('UNEXPECTED_ERROR', err.message, false);
    console.error(err.message);
    process.exit(1);
  });
