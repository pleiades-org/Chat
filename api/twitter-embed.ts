export const config = {
    runtime: 'edge',
};

interface SuccessResponse {
    success: true;
    fxData?: unknown;
    syndicationData?: unknown;
}

interface ErrorResponse {
    success: false;
    error: string;
}

const CORS_HEADERS: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(payload: SuccessResponse | ErrorResponse, status = 200): Response {
    return Response.json(payload, {
        status,
        headers: {
            ...CORS_HEADERS,
            'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
    });
}

async function fetchJson(url: string): Promise<unknown | null> {
    try {
        const response = await fetch(url, {
            headers: {
                Accept: 'application/json',
            },
        });
        if (!response.ok) {
            return null;
        }
        const text = await response.text();
        if (!text.trim().startsWith('{') && !text.trim().startsWith('[')) {
            return null;
        }
        return JSON.parse(text);
    } catch {
        return null;
    }
}

export default async function handler(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 200, headers: CORS_HEADERS });
    }

    if (request.method !== 'GET') {
        return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
    }

    try {
        const requestUrl = new URL(request.url);
        const tweetId = requestUrl.searchParams.get('tweetId')?.trim();
        const username = requestUrl.searchParams.get('username')?.trim();

        if (!tweetId || !/^\d+$/.test(tweetId)) {
            return jsonResponse({ success: false, error: 'Invalid or missing tweetId' }, 400);
        }

        const safeUsername = username && /^[A-Za-z0-9_]+$/.test(username) ? username : null;

        const fxUrl = safeUsername
            ? `https://api.fxtwitter.com/${safeUsername}/status/${tweetId}`
            : `https://api.fxtwitter.com/i/status/${tweetId}`;
        const fxData = await fetchJson(fxUrl);

        if (fxData && typeof fxData === 'object' && (fxData as { tweet?: unknown }).tweet) {
            return jsonResponse({ success: true, fxData });
        }

        const syndicationUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&token=0`;
        const syndicationData = await fetchJson(syndicationUrl);

        if (syndicationData && typeof syndicationData === 'object') {
            return jsonResponse({ success: true, syndicationData });
        }

        return jsonResponse({ success: false, error: 'Unable to resolve tweet metadata' }, 502);
    } catch {
        return jsonResponse({ success: false, error: 'Internal server error' }, 500);
    }
}
