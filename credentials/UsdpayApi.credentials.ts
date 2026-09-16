import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class UsdpayApi implements ICredentialType {
	name = 'usdpayApi';

	displayName = 'USDPAY API';

	icon = 'file:../nodes/Usdpay/usdpay.svg' as const;

	documentationUrl = 'https://usdpay.me/docs/payments';

	properties: INodeProperties[] = [
		{
			displayName: 'Secret API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'sk_live_...',
			description: 'The secret API key from USDPAY Dashboard → Stores → API / Webhook',
		},
		{
			displayName: 'Webhook Secret',
			name: 'webhookSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'The webhook signing secret from USDPAY Dashboard → Stores → API / Webhook',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://usdpay.me',
			url: '/api/invoices',
			method: 'GET',
		},
	};
}
