import type {
	IExecuteFunctions,
	IDataObject,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	sanitizedApiError,
	unwrapInvoiceResponse,
	type UsdpayApiResponse,
} from './helpers';

const fiatCurrencies = [
	'AED', 'ARS', 'AUD', 'BDT', 'BHD', 'BMD', 'BRL', 'CAD', 'CHF', 'CLP', 'CNY', 'CZK',
	'DKK', 'EUR', 'GBP', 'GEL', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'JPY', 'KRW', 'KWD',
	'LKR', 'MXN', 'MYR', 'NGN', 'NOK', 'NZD', 'PHP', 'PKR', 'PLN', 'RUB', 'SAR', 'SEK',
	'SGD', 'THB', 'TRY', 'TWD', 'UAH', 'USD', 'VND', 'ZAR',
].map((currency) => ({ name: currency, value: currency }));

export class Usdpay implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'USDPAY',
		name: 'usdpay',
		icon: { light: 'file:usdpay.svg', dark: 'file:usdpay.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Accept and manage USDT payments with USDPAY',
		defaults: { name: 'USDPAY' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'usdpayApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Invoice', value: 'invoice' }],
				default: 'invoice',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['invoice'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						description: 'Create a USDT payment invoice',
						action: 'Create an invoice',
					},
					{
						name: 'Get',
						value: 'get',
						description: 'Get the current state of an invoice',
						action: 'Get an invoice',
					},
				],
				default: 'create',
			},
			{
				displayName: 'Amount',
				name: 'amount',
				type: 'string',
				required: true,
				default: '',
				placeholder: '49.00',
				description:
					'The order amount as a decimal string. It is treated as USDT when Currency is not set.',
				displayOptions: { show: { resource: ['invoice'], operation: ['create'] } },
			},
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'ORDER-1042-create',
				description:
					'A stable unique key for this invoice creation attempt. Reuse it when retrying the same operation.',
				displayOptions: { show: { resource: ['invoice'], operation: ['create'] } },
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['invoice'], operation: ['create'] } },
				options: [
					{
						displayName: 'Callback URL',
						name: 'callbackUrl',
						type: 'string',
						default: '',
						placeholder: 'https://merchant.example/usdpay/webhook',
						description: 'The HTTPS endpoint that receives signed invoice events',
					},
					{
						displayName: 'Currency',
						name: 'currency',
						type: 'options',
						default: '',
						options: [{ name: 'USDT (No Conversion)', value: '' }, ...fiatCurrencies],
						description:
							'Optional ISO 4217 fiat currency. Leave as USDT when Amount is already denominated in USDT.',
					},
					{
						displayName: 'Expires In Minutes',
						name: 'expiresInMinutes',
						type: 'number',
						default: 30,
						typeOptions: { minValue: 15, maxValue: 60, numberStepSize: 1 },
						description: 'Invoice lifetime from 15 to 60 minutes',
					},
					{
						displayName: 'Network',
						name: 'network',
						type: 'options',
						default: '',
						options: [
							{ name: 'Customer Chooses', value: '' },
							{ name: 'BNB Smart Chain (BEP20)', value: 'BEP20' },
							{ name: 'TON', value: 'TON' },
							{ name: 'TRON (TRC20)', value: 'TRC20' },
						],
						description: 'The payment network. Leave unset to let the customer choose at checkout.',
					},
					{
						displayName: 'Order ID',
						name: 'orderId',
						type: 'string',
						default: '',
						placeholder: 'ORDER-1042',
						description: 'Your internal order reference',
					},
					{
						displayName: 'Return URL',
						name: 'returnUrl',
						type: 'string',
						default: '',
						placeholder: 'https://merchant.example/orders/1042',
						description: 'The HTTPS page the customer can return to after checkout',
					},
				],
			},
			{
				displayName: 'Invoice ID',
				name: 'invoiceId',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'inv_...',
				description: 'The USDPAY invoice ID',
				displayOptions: { show: { resource: ['invoice'], operation: ['get'] } },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const operation = this.getNodeParameter('operation', itemIndex) as string;
				let requestOptions: IHttpRequestOptions;

				if (operation === 'create') {
					const amount = this.getNodeParameter('amount', itemIndex) as string;
					const idempotencyKey = this.getNodeParameter('idempotencyKey', itemIndex) as string;
					const additionalFields = this.getNodeParameter(
						'additionalFields', itemIndex, {},
					) as IDataObject;
					const body: IDataObject = { amount };

					for (const field of [
						'callbackUrl', 'currency', 'expiresInMinutes', 'network', 'orderId', 'returnUrl',
					]) {
						const value = additionalFields[field];
						if (value !== undefined && value !== null && value !== '') body[field] = value;
					}

					requestOptions = {
						method: 'POST',
						url: 'https://usdpay.me/api/invoices',
						headers: { 'Idempotency-Key': idempotencyKey },
						body,
						json: true,
					};
				} else if (operation === 'get') {
					const invoiceId = this.getNodeParameter('invoiceId', itemIndex) as string;
					requestOptions = {
						method: 'GET',
						url: `https://usdpay.me/api/invoices/${encodeURIComponent(invoiceId)}`,
						json: true,
					};
				} else {
					throw new NodeOperationError(this.getNode(), `Unsupported operation: ${operation}`, {
						itemIndex,
					});
				}

				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this, 'usdpayApi', requestOptions,
				)) as UsdpayApiResponse;

				returnData.push({
					json: unwrapInvoiceResponse(response),
					pairedItem: { item: itemIndex },
				});
			} catch (error) {
				const safeError = sanitizedApiError(error);
				if (this.continueOnFail()) {
					returnData.push({ json: safeError, pairedItem: { item: itemIndex } });
					continue;
				}
				throw new NodeApiError(this.getNode(), safeError, { itemIndex });
			}
		}

		return [returnData];
	}
}
