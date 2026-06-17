'use strict';

/**
 * paypal:checkout — Section 02 Exercise
 *
 * Implement a real PayPal Orders v2 create → approve → capture flow.
 * Fix the 4 TODOs to make it work, then run the eval to verify.
 *
 * ── Setup (do this before you start) ──────────────────────────────────────────
 *  1. Go to https://developer.paypal.com → My Apps & Credentials
 *  2. Click "Create App" under Sandbox → copy Client ID and Client Secret
 *  3. Save them:
 *       node cli/src/index.js workshop:config \
 *         --paypal-client-id <id> \
 *         --paypal-secret <secret>
 *
 * ── Run ───────────────────────────────────────────────────────────────────────
 *  Human:  node cli/src/index.js paypal:checkout
 *  Eval:   node evals/checkout.eval.js
 */

const chalk = require('chalk');
const {
  isAgent, emitEvent, emitComplete, emitError, getSpinner, FlowState,
} = require('../../utils/agent');
const { agentText, agentConfirm } = require('../../utils/prompt');
const { readConfigFile } = require('../../utils/config');

const SANDBOX = 'https://api-m.sandbox.paypal.com';

// ── TODO-1: Implement getAccessToken ──────────────────────────────────────────
//
// Call the PayPal OAuth2 token endpoint to get a Bearer token.
//
//   URL:     POST https://api-m.sandbox.paypal.com/v1/oauth2/token
//   Auth:    Basic base64(clientId + ':' + secret)
//            → use: Buffer.from(`${clientId}:${secret}`).toString('base64')
//   Headers: Content-Type: application/x-www-form-urlencoded
//   Body:    grant_type=client_credentials
//
// Return the access_token string from the JSON response.
// If the response is not ok, throw new Error(data.error_description).
//
async function getAccessToken(clientId, secret) {
  // TODO-1: implement
  throw new Error('TODO-1: getAccessToken not implemented');
}

// ── TODO-2: Implement createOrder ─────────────────────────────────────────────
//
// Create a PayPal order using the Orders v2 API.
//
//   URL:     POST https://api-m.sandbox.paypal.com/v2/checkout/orders
//   Auth:    Bearer <token>
//   Headers: Content-Type: application/json
//            PayPal-Request-Id: <unique string to prevent duplicates>
//   Body (human mode):
//   {
//     "intent": "CAPTURE",
//     "purchase_units": [{ "amount": { "currency_code": currency, "value": amount } }],
//     "payment_source": {
//       "paypal": {
//         "experience_context": {
//           "landing_page": "LOGIN",
//           "user_action": "PAY_NOW",
//           "return_url": "https://example.com/return",
//           "cancel_url":  "https://example.com/cancel"
//         }
//       }
//     }
//   }
//
// Return { id: order.id, approve_url: <payer-action link href>, auto_captured: false }
//   → find approve_url with: data.links.find(l => l.rel === 'payer-action')?.href
//
// ── PayPal Sandbox Test Cards (use at the approve URL) ────────────────────────
//   Visa (always approves):
//     Number:  4111 1111 1111 1111   Expiry: 12/2027   CVV: 123
//
//   Mastercard:
//     Number:  5425 2334 3010 9903   Expiry: 12/2027   CVV: 123
//
// ── Eval mode (evalMode = true) ───────────────────────────────────────────────
// Replace payment_source with a card so no browser approval is needed:
//   "payment_source": {
//     "card": {
//       "number": "4111111111111111",
//       "expiry": "2027-12",
//       "name": "Test Buyer",
//       "security_code": "123",
//       "billing_address": { "country_code": "US" }
//     }
//   }
// If the order status is already "COMPLETED" after create, return auto_captured: true.
// ─────────────────────────────────────────────────────────────────────────────
//
async function createOrder(token, amount, currency, evalMode = false) {
  // TODO-2: implement
  throw new Error('TODO-2: createOrder not implemented');
}

// ── TODO-3: Implement captureOrder ────────────────────────────────────────────
//
// Capture (charge) an approved PayPal order.
//
//   URL:     POST https://api-m.sandbox.paypal.com/v2/checkout/orders/{orderId}/capture
//   Auth:    Bearer <token>
//   Headers: Content-Type: application/json
//   Body:    {} (empty object)
//
// Return the full response JSON.
// If response is not ok, throw new Error(data.details?.[0]?.description || data.message).
//
async function captureOrder(token, orderId) {
  // TODO-3: implement
  throw new Error('TODO-3: captureOrder not implemented');
}

// ─────────────────────────────────────────────────────────────────────────────
// The command action below is provided — do not modify it.
// Your job is to implement the 3 API functions above and add emitComplete (TODO-4).
// ─────────────────────────────────────────────────────────────────────────────

async function paypalCheckout(program) {
  program
    .command('paypal:checkout')
    .description('Section 02 — PayPal Orders v2: create → approve → capture')
    .option('--amount <amount>',     'Amount in USD',     '1.00')
    .option('--currency <currency>', 'Currency code',     'USD')
    .option('--eval',                'Eval mode: use test card, skip browser approval')
    .action(async (opts) => {
      const agent    = isAgent();
      const evalMode = !!opts.eval;
      const state    = new FlowState('paypal-checkout');
      await state.init();

      if (!agent) {
        console.log(chalk.bold.blue('\n  💳  PayPal Checkout — Section 02\n'));
        if (evalMode) console.log(chalk.dim('  [eval mode — using test card]\n'));
      }

      // Read saved PayPal credentials
      const cfg      = readConfigFile();
      const clientId = process.env.PAYPAL_CLIENT_ID || cfg.paypal_client_id;
      const secret   = process.env.PAYPAL_SECRET    || cfg.paypal_secret;

      if (!clientId || !secret) {
        emitError('MISSING_CREDENTIALS',
          'PayPal credentials not set. Run: node cli/src/index.js workshop:config --paypal-client-id <id> --paypal-secret <secret>',
          false);
        if (!agent) {
          console.error(chalk.red(
            '\n  ✗ PayPal credentials not configured.\n' +
            '  Run: node cli/src/index.js workshop:config \\\n' +
            '         --paypal-client-id <id> --paypal-secret <secret>\n'
          ));
        }
        return;
      }

      // ── Step 1: Player name ────────────────────────────────────────────────
      const playerName = await agentText({
        message:      'Your name',
        defaultValue: 'Workshop Attendee',
        placeholder:  'Workshop Attendee',
        step: 1, of: 3, field: 'player_name',
      });
      if (!playerName) return;
      await state.setStep('step_1', { player_name: playerName });

      // ── Step 2: Amount ─────────────────────────────────────────────────────
      const amount = await agentText({
        message:      'Amount to charge (USD)',
        defaultValue: opts.amount || '1.00',
        placeholder:  '1.00',
        step: 2, of: 3, field: 'amount',
      });
      if (!amount) return;
      await state.setStep('step_2', { amount, currency: opts.currency });

      // ── Get access token (TODO-1) ──────────────────────────────────────────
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

      // ── Create order (TODO-2) ──────────────────────────────────────────────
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
        event:      'order_created',
        order_id:   order.id,
        amount,
        currency:   opts.currency,
        approve_url: order.approve_url || null,
        eval_mode:  evalMode,
      });
      await state.setStep('step_3', { order_id: order.id });

      // ── Browser approval (human mode only) ────────────────────────────────
      if (!evalMode && !order.auto_captured) {
        if (!agent) {
          console.log(chalk.bold('\n  Approve the payment:\n'));
          console.log('  ' + chalk.cyan(order.approve_url));
          console.log(chalk.dim('\n  1. Open the URL above in your browser'));
          console.log(chalk.dim('  2. Log in with your sandbox account'));
          console.log(chalk.dim('     OR use the test card from the exercise comments'));
          console.log(chalk.dim('  3. Approve the payment and come back here\n'));
        }
        const approved = await agentConfirm({
          message:      'Payment approved in browser? Ready to capture?',
          step: 3, of: 3, field: 'capture_now',
          initialValue: true,
        });
        if (!approved) {
          emitEvent({ event: 'order_cancelled', order_id: order.id });
          if (!agent) console.log(chalk.yellow('\n  Order cancelled — not captured.\n'));
          return;
        }
      }

      // ── Capture order (TODO-3) ─────────────────────────────────────────────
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
        // Card payment was auto-captured in createOrder
        capture = { status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ id: order.id, amount: { value: amount, currency_code: opts.currency } }] } }] };
      }

      const captureUnit = capture.purchase_units?.[0]?.payments?.captures?.[0];
      emitEvent({
        event:      'order_captured',
        order_id:   order.id,
        status:     capture.status,
        amount:     captureUnit?.amount?.value,
        currency:   captureUnit?.amount?.currency_code,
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

      // TODO-4: call emitComplete with the order ID as the output file
      //   Hint: emitComplete([`receipt-${order.id}.json`], ['node cli/src/index.js quest:play'])
    });
}

module.exports = { paypalCheckout };
