'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
	sanitizedApiError,
	unwrapInvoiceResponse,
	verifyWebhookSignature,
} = require('../dist/nodes/Usdpay/helpers.js');

const rawBody = Buffer.from(
	'{"id":"evt_test_01","type":"invoice.paid","event":"invoice.paid","idempotency_key":"invoice.paid:inv_test_01:paid","created_at":"2026-08-10T00:00:00.000Z","invoice":{"id":"inv_test_01","orderId":"order_1042","status":"paid"}}',
);
const signature = 'sha256=a70ae618dcfae0f208b930162aae1bfce14a1b27f2d3cc96c59ba650fd605a30';

test('verifies the official USDPAY webhook test vector', () => {
	assert.equal(verifyWebhookSignature(rawBody, signature, 'test_webhook_secret'), true);
});

test('rejects invalid or malformed signatures', () => {
	assert.equal(verifyWebhookSignature(rawBody, signature, 'wrong_secret'), false);
	assert.equal(verifyWebhookSignature(rawBody, 'sha256=abc', 'test_webhook_secret'), false);
	assert.equal(verifyWebhookSignature(rawBody, '', 'test_webhook_secret'), false);
});

test('returns invoice fields at the top level', () => {
	assert.deepEqual(
		unwrapInvoiceResponse({ invoice: { id: 'inv_1', checkoutUrl: 'https://example.test' }, idempotent: true }),
		{ id: 'inv_1', checkoutUrl: 'https://example.test', idempotent: true },
	);
});

test('sanitizes authentication and rate-limit errors', () => {
	assert.deepEqual(
		sanitizedApiError({ statusCode: 401, message: 'Bearer sk_live_secret rejected' }),
		{ message: 'Authentication failed. Check your USDPAY API key.', statusCode: 401 },
	);
	assert.deepEqual(
		sanitizedApiError({
			statusCode: 429,
			response: { headers: { 'retry-after': '15' }, body: { error: 'rate_limited', requestId: 'req_1' } },
		}),
		{
			message: 'USDPAY rate limit reached. Retry after 15 seconds.',
			statusCode: 429,
			code: 'rate_limited',
			requestId: 'req_1',
			retryAfter: '15',
		},
	);
});
