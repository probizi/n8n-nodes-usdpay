import { createHmac, timingSafeEqual } from 'crypto';
import type { IDataObject, JsonObject } from 'n8n-workflow';

export interface UsdpayApiResponse extends IDataObject {
	invoice?: IDataObject;
	idempotent?: boolean;
}

export function unwrapInvoiceResponse(response: UsdpayApiResponse): IDataObject {
	if (!response.invoice || typeof response.invoice !== 'object' || Array.isArray(response.invoice)) {
		return response;
	}

	const { invoice, ...metadata } = response;
	return {
		...invoice,
		...metadata,
	};
}

export function verifyWebhookSignature(
	rawBody: Buffer,
	signatureHeader: string,
	secret: string,
): boolean {
	if (!secret || !/^sha256=[a-f0-9]{64}$/.test(signatureHeader)) {
		return false;
	}

	const supplied = Buffer.from(signatureHeader.slice(7), 'hex');
	const expected = createHmac('sha256', secret).update(rawBody).digest();

	return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

interface HttpErrorLike {
	message?: string;
	statusCode?: number;
	httpCode?: number;
	response?: {
		statusCode?: number;
		body?: unknown;
		headers?: Record<string, unknown>;
	};
}

function errorBody(error: HttpErrorLike): IDataObject {
	const body = error.response?.body;
	if (body && typeof body === 'object' && !Array.isArray(body)) {
		return body as IDataObject;
	}
	return {};
}

export function sanitizedApiError(error: unknown): JsonObject {
	const source = (error ?? {}) as HttpErrorLike;
	const body = errorBody(source);
	const statusCode = source.statusCode ?? source.httpCode ?? source.response?.statusCode;
	const retryAfter = source.response?.headers?.['retry-after'];
	const requestId = body.requestId ?? body.request_id;
	const code = body.error ?? body.code;

	let message =
		typeof body.message === 'string'
			? body.message
			: typeof source.message === 'string'
				? source.message
				: 'USDPAY request failed.';

	if (statusCode === 401) {
		message = 'Authentication failed. Check your USDPAY API key.';
	} else if (statusCode === 429) {
		message = retryAfter
			? `USDPAY rate limit reached. Retry after ${String(retryAfter)} seconds.`
			: 'USDPAY rate limit reached. Retry the request later.';
	}

	return {
		message,
		...(statusCode ? { statusCode } : {}),
		...(typeof code === 'string' ? { code } : {}),
		...(typeof requestId === 'string' ? { requestId } : {}),
		...(retryAfter !== undefined ? { retryAfter: String(retryAfter) } : {}),
	};
}
