import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { verifyWebhookSignature } from '../Usdpay/helpers';

function firstHeader(value: string | string[] | undefined): string {
	if (Array.isArray(value)) return value[0] ?? '';
	return value ?? '';
}

export class UsdpayTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'USDPAY Trigger',
		name: 'usdpayTrigger',
		icon: { light: 'file:usdpay.svg', dark: 'file:usdpay.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Start a workflow when a signed USDPAY invoice event arrives',
		defaults: { name: 'USDPAY Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'usdpayApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName:
					'Copy the Production Webhook URL above and add it in USDPAY Dashboard → Stores → API / Webhook.',
				name: 'setupNotice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'All Events',
						value: 'all',
						description: 'Start for every supported invoice event',
					},
					{
						name: 'Invoice Expired',
						value: 'invoice.expired',
						description: 'Start when an invoice expires',
					},
					{
						name: 'Invoice Paid',
						value: 'invoice.paid',
						description: 'Start when an invoice is confirmed as paid',
					},
				],
				default: 'invoice.paid',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		const response = this.getResponseObject();
		const credentials = await this.getCredentials('usdpayApi');
		const webhookSecret = String(credentials.webhookSecret ?? '');
		const signature = firstHeader(request.headers['x-usdpay-signature']);
		const rawBody = request.rawBody;

		if (!Buffer.isBuffer(rawBody) || !verifyWebhookSignature(rawBody, signature, webhookSecret)) {
			response.status(401).send('Unauthorized').end();
			return { noWebhookResponse: true };
		}

		const body = this.getBodyData();
		const event = String(body.event ?? body.type ?? '');
		const headerEvent = firstHeader(request.headers['x-usdpay-event']);
		const bodyIdempotencyKey = String(body.idempotency_key ?? body.idempotencyKey ?? '');
		const headerIdempotencyKey = firstHeader(request.headers['x-usdpay-idempotency-key']);

		if (
			!['invoice.paid', 'invoice.expired'].includes(event) ||
			(headerEvent && headerEvent !== event) ||
			(headerIdempotencyKey &&
				bodyIdempotencyKey &&
				headerIdempotencyKey !== bodyIdempotencyKey)
		) {
			response.status(400).send('Invalid USDPAY event').end();
			return { noWebhookResponse: true };
		}

		const selectedEvent = this.getNodeParameter('event') as string;
		if (selectedEvent !== 'all' && selectedEvent !== event) {
			return { webhookResponse: 'OK' };
		}

		const output: IDataObject = {
			...body,
			event,
			idempotencyKey: bodyIdempotencyKey || headerIdempotencyKey,
			deliveryId: firstHeader(request.headers['x-usdpay-delivery']),
		};

		return {
			workflowData: [this.helpers.returnJsonArray(output)],
		};
	}
}
