'use strict';

/**
 * paypal:checkout-solution — Section 02 reference solution
 *
 * Compare with checkout-exercise.js to see all 4 TODO completions.
 *
 * Run (human): node cli/src/index.js paypal:checkout-solution
 * Run (eval):  node evals/checkout.eval.js
 */

const chalk = require('chalk');
const {
  isAgent, emitEvent, emitComplete, emitError, getSpinner, FlowState,
} = require('../../utils/agent');
const { agentText, agentConfirm } = require('../../utils/prompt');
const { readConfigFile } = require('../../utils/config');

const SANDBOX = 'https://api-m.sandbox.paypal.com';

// ── TODO-1 SOLUTION: getAccessToken ──────────────────────────────────────────
async function getAccessToken(clientId, secret) {
  const creds = Buffer.from(`${clientId}:${secret}`).toString('base64');
  const res = await fetch(`${SANDBOX}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${creds}`,
      'Content-Type':  'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || `Auth failed: ${res.status}`);
  return data.access_token;
}

// ── TODO-2 SOLUTION: createOrder ──────────────────────────────────────────────
async function createOrder(token, amount, currency, evalMode = false) {
  const body = {
    intent: 'CAPTURE',
    purchase_units: [{ amount: { currency_code: currency, value: amount } }],
  };

  if (evalMode) {
    // Eval mode: use test card so no browser approval is needed
    body.payment_source = {
      card: {
        number:           '4111111111111111',
        expiry:           '2027-12',
        name:             'Test Buyer',
        security_code:    '123',
        billing_address:  { country_code: 'US' },
      },
    };
  } else {
    // Human mode: redirect flow — user approves at approve_url
    body.payment_source = {
      paypal: {
        experience_context: {
          payment_method_preference: 'IMMEDIATE_PAYMENT_REQUIRED',
          landing_page:  'LOGIN',
          user_action:   'PAY_NOW',
          return_url:    'https://example.com/return',
          cancel_url:    'https://example.com/cancel',
        },
      },
    };
  }

  const res = await fetch(`${SANDBOX}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      'Authorization':   `Bearer ${token}`,
      'Content-Type':    'application/json',
      'PayPal-Request-Id': `workshop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.details?.[0]?.description || data.message || `Order create failed: ${res.status}`);
  }

  // Card payment may complete immediately (no separate capture needed)
  if (data.status === 'COMPLETED') {
    return { id: data.id, approve_url: null, auto_captured: true };
  }

  const approveUrl = data.links?.find((l) => l.rel === 'payer-action')?.href;
  return { id: data.id, approve_url: approveUrl, auto_captured: false };
}

// ── TODO-3 SOLUTION: captureOrder ─────────────────────────────────────────────
async function captureOrder(token, orderId) {
  const res = await fetch(`${SANDBOX}/v2/checkout/orders/${orderId}/capture`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.details?.[0]?.description || data.message || `Capture failed: ${res.status}`);
  }
  return data;
}

// ─────────────────────────────────────────────────────────────────────────────

async function paypalCheckoutSolution(program) {
  program
    .command('paypal:checkout-solution')
    .description('Section 02 solution — PayPal Orders v2: create → approve → capture')
    .option('--amount <amount>',     'Amount in USD',  '1.00')
    .option('--currency <currency>', 'Currency code',  'USD')
    .option('--eval',                'Eval mode: use test card, skip browser approval')
    .action(async (opts) => {
      const agent    = isAgent();
      const evalMode = !!opts.eval;
      const state    = new FlowState('paypal-checkout');
      await state.init();

      if (!agent) {
        console.log(chalk.bold.blue('\n  💳  PayPal Checkout — Section 02 Solution\n'));
        if (evalMode) console.log(chalk.dim('  [eval mode — using test card]\n'));
      }

      const cfg      = readConfigFile();
      const clientId = process.env.PAYPAL_CLIENT_ID || cfg.paypal_client_id;
      const secret   = process.env.PAYPAL_SECRET    || cfg.paypal_secret;

      if (!clientId || !secret) {
        emitError('MISSING_CREDENTIALS',
          'PayPal credentials not set. Run: node cli/src/index.js workshop:config --paypal-client-id <id> --paypal-secret <secret>',
          false);
        return;
      }

      // Step 1: Player name
      const playerName = await agentText({
        message: 'Your name', defaultValue: 'Workshop Attendee',
        placeholder: 'Workshop Attendee', step: 1, of: 3, field: 'player_name',
      });
      if (!playerName) return;
      await state.setStep('step_1', { player_name: playerName });

      // Step 2: Amount
      const amount = await agentText({
        message: 'Amount to charge (USD)', defaultValue: opts.amount || '1.00',
        placeholder: '1.00', step: 2, of: 3, field: 'amount',
      });
      if (!amount) return;
      await state.setStep('step_2', { amount, currency: opts.currency });

      // Get access token
      const tokenSpinner = getSpinner('Getting PayPal access token...').start();
      let token;
      try {
        token = await getAccessToken(clientId, secret);
        tokenSpinner.succeed('Access token obtained');
        emitEvent({ event: 'token_obtained', sandbox: true });
      } catch (e) {
        tokenSpinner.fail('Failed to get access token');
        emitError('AUTH_FAILED', e.message, false);
        return;
      }

      // Create order
      const orderSpinner = getSpinner('Creating PayPal order...').start();
      let order;
      try {
        order = await createOrder(token, amount, opts.currency, evalMode);
        orderSpinner.succeed(`Order created: ${order.id}`);
      } catch (e) {
        orderSpinner.fail('Failed to create order');
        emitError('ORDER_CREATE_FAILED', e.message, false);
        return;
      }

      emitEvent({
        event: 'order_created', order_id: order.id, amount,
        currency: opts.currency, approve_url: order.approve_url || null, eval_mode: evalMode,
      });
      await state.setStep('step_3', { order_id: order.id });

      // Browser approval (human mode only)
      if (!evalMode && !order.auto_captured) {
        if (!agent) {
          console.log(chalk.bold('\n  Approve the payment:\n'));
          console.log('  ' + chalk.cyan(order.approve_url));
          console.log(chalk.dim('\n  1. Open the URL above in your browser'));
          console.log(chalk.dim('  2. Log in with your sandbox account'));
          console.log(chalk.dim('     OR use the test card: 4111 1111 1111 1111  12/2027  CVV: 123'));
          console.log(chalk.dim('  3. Approve the payment and come back here\n'));
        }
        const approved = await agentConfirm({
          message: 'Payment approved in browser? Ready to capture?',
          step: 3, of: 3, field: 'capture_now', initialValue: true,
        });
        if (!approved) {
          emitEvent({ event: 'order_cancelled', order_id: order.id });
          if (!agent) console.log(chalk.yellow('\n  Order cancelled — not captured.\n'));
          return;
        }
      }

      // Capture order
      let capture;
      if (!order.auto_captured) {
        const captureSpinner = getSpinner('Capturing payment...').start();
        try {
          capture = await captureOrder(token, order.id);
          captureSpinner.succeed('Payment captured!');
        } catch (e) {
          captureSpinner.fail('Capture failed');
          emitError('CAPTURE_FAILED', e.message, true);
          return;
        }
      } else {
        capture = {
          status: 'COMPLETED',
          purchase_units: [{ payments: { captures: [{ id: order.id, amount: { value: amount, currency_code: opts.currency } }] } }],
        };
      }

      const captureUnit = capture.purchase_units?.[0]?.payments?.captures?.[0];
      emitEvent({
        event: 'order_captured', order_id: order.id, status: capture.status,
        amount: captureUnit?.amount?.value, currency: captureUnit?.amount?.currency_code,
        capture_id: captureUnit?.id,
      });

      if (!agent) {
        console.log(chalk.bold.green(
          `\n  ✓ $${captureUnit?.amount?.value} ${captureUnit?.amount?.currency_code} captured successfully!`
        ));
        console.log(chalk.dim(`  Order ID:   ${order.id}`));
        console.log(chalk.dim(`  Capture ID: ${captureUnit?.id}\n`));
      }

      await state.complete();

      // TODO-4 SOLUTION: emitComplete with receipt
      emitComplete(
        [`receipt-${order.id}.json`],
        ['node cli/src/index.js quest:play', 'node cli/src/index.js paypal:checkout']
      );
    });
}

module.exports = { paypalCheckoutSolution };
