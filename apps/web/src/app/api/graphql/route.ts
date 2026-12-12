import { NextRequest, NextResponse } from 'next/server';
import { buildTrustedProxyHeaders, readProxySecret } from '@/lib/trusted-proxy-headers';

// An unset or unusable secret is logged by this route only (the API cannot tell it from a direct call): one fixed line per process, never a value or an IP.
let warnedSecretUnset = false;
function warnIfSecretUnset() {
  if (warnedSecretUnset || readProxySecret()) return;
  warnedSecretUnset = true;
  console.error('graphql_proxy_secret_unset: GRAPHQL_PROXY_SECRET is unset, shorter than 32 characters or not a valid header value; visitor IPs are not forwarded to the API');
}

export async function POST(req: NextRequest) {
  const backendUrl = process.env.BACKEND_GRAPHQL_URL || 'http://localhost:4001/graphql';
  
  warnIfSecretUnset();

  try {
    const body = await req.json();
    
    const response = await fetch(backendUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Forward authorization headers if any
        ...(req.headers.get('authorization') ? { 'authorization': req.headers.get('authorization')! } : {}),
        // The visitor IP and the proxy secret (Story 0.57). Built from scratch: no inbound x-festgrid-* header is ever copied.
        ...buildTrustedProxyHeaders(req.headers),
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error('GraphQL Proxy Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
