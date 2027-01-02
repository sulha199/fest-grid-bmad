import { buildServer } from '../server.js';
import { beginRequest, endRequest, startWatchdog } from '../lib/observability/request-tracker.js';
import { beginPortInvocation, flushPortComparisons } from '../lib/ports/remote.js';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';

const yogaServer = buildServer();

// How long all remote port calls of one request may wait together: the request has about 28 s.
const PORT_CALL_BUDGET_MS = 8_000;

export const handler = async (
  event: APIGatewayProxyEvent,
  context: Context
): Promise<APIGatewayProxyResult> => {
  const url = `https://${event.requestContext.domainName || 'localhost'}${event.path}${
    event.queryStringParameters
      ? '?' + new URLSearchParams(event.queryStringParameters as Record<string, string>).toString()
      : ''
  }`;

  const request = new Request(url, {
    method: event.httpMethod,
    headers: event.headers as Record<string, string>,
    body: event.body ? Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8') : undefined,
  });

  const tracked = beginRequest(context.awsRequestId);
  const stopWatchdog = startWatchdog(tracked, context.getRemainingTimeInMillis?.() ?? NaN);
  beginPortInvocation({ fn: 'api', context, budgetMs: PORT_CALL_BUDGET_MS });
  try {
    const response = await yogaServer.handleRequest(request, { event, context } as any);

    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });

    return {
      statusCode: response.status,
      headers,
      body: await response.text(),
    };
  } finally {
    await flushPortComparisons();
    stopWatchdog();
    endRequest(tracked);
  }
};
