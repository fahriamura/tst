import { getTransactionId } from './transactionId.js';
import { getCsrfToken, validateLiveTwitterConfig } from './config.js';
import { validateTweetText } from './validation.js';

async function createHeaders(config) {
  return createHeadersForUrl(config, config.twitter?.createTweetUrl);
}

async function createHeadersForUrl(config, url) {
  const transactionId = await getTransactionId(config, {
    method: 'POST',
    url
  });
  const headers = {
    authorization: `Bearer ${config.auth.bearerToken}`,
    cookie: config.auth.cookie,
    'x-csrf-token': getCsrfToken(config),
    'user-agent': config.auth.userAgent || 'Mozilla/5.0',
    'content-type': 'application/json',
    accept: '*/*',
    'x-twitter-active-user': 'yes',
    'x-twitter-auth-type': 'OAuth2Session',
    'x-twitter-client-language': config.auth.language || 'en'
  };

  if (transactionId) {
    headers['x-client-transaction-id'] = transactionId;
  }

  return headers;
}

function canCreateHeaders(config) {
  return Boolean(config.auth?.bearerToken && config.auth?.cookie && getCsrfToken(config));
}

function sanitizeHeaders(headers) {
  return {
    ...headers,
    authorization: headers.authorization ? 'Bearer [redacted]' : undefined,
    cookie: headers.cookie ? '[redacted]' : undefined,
    'x-csrf-token': headers['x-csrf-token'] ? '[redacted]' : undefined
  };
}

const FRIENDSHIP_ENDPOINTS = {
  follow: 'https://api.x.com/1.1/friendships/create.json',
  unfollow: 'https://api.x.com/1.1/friendships/destroy.json'
};

export function resolveFriendshipTarget(target) {
  const userId = target.userId?.trim();
  const username = target.username?.trim().replace(/^@/, '');
  const targetCount = Number(Boolean(userId)) + Number(Boolean(username));

  if (targetCount !== 1) {
    throw new Error('Provide exactly one target with --user-id or --username.');
  }

  if (userId) {
    return { type: 'user_id', value: userId };
  }

  return { type: 'screen_name', value: username };
}

export async function createFriendship(config, target, options = {}) {
  return requestFriendship(config, 'follow', target, options);
}

export async function destroyFriendship(config, target, options = {}) {
  return requestFriendship(config, 'unfollow', target, options);
}

async function requestFriendship(config, action, target, options) {
  const resolvedTarget = resolveFriendshipTarget(target);
  const url = FRIENDSHIP_ENDPOINTS[action];
  const body = new URLSearchParams({ [resolvedTarget.type]: resolvedTarget.value }).toString();

  if (options.dryRun) {
    const headers = canCreateHeaders(config) ? sanitizeHeaders(await createFriendshipHeaders(config, url)) : undefined;

    return {
      dryRun: true,
      action,
      accountId: options.accountId,
      url,
      target: resolvedTarget,
      headers,
      body
    };
  }

  validateLiveTwitterConfig(config);

  const headers = await createFriendshipHeaders(config, url);
  const { response, body: responseBody, attempts } = await fetchWithRetry(config, {
    url,
    method: 'POST',
    headers,
    body
  });
  const parsedBody = safeParseJson(responseBody);

  return {
    action,
    accountId: options.accountId,
    status: response.status,
    attempts,
    target: resolvedTarget,
    user: summarizeFriendshipUser(parsedBody),
    body: parsedBody
  };
}

async function createFriendshipHeaders(config, url) {
  const headers = await createHeadersForUrl(config, url);
  headers['content-type'] = 'application/x-www-form-urlencoded';
  return headers;
}

function summarizeFriendshipUser(body) {
  if (!body || typeof body !== 'object') {
    return undefined;
  }

  return {
    id: body.id_str || body.id,
    username: body.screen_name ? `@${body.screen_name}` : undefined,
    name: body.name,
    following: body.following
  };
}

export function createTweetPayload(config, text) {
  return {
    variables: {
      tweet_text: text,
      dark_request: false,
      media: {
        media_entities: [],
        possibly_sensitive: false
      },
      semantic_annotation_ids: []
    },
    features: config.twitter?.features || {},
    fieldToggles: config.twitter?.fieldToggles || {}
  };
}

export async function createTweet(config, text, options = {}) {
  const finalText = validateTweetText(text, options.maxLength);
  const payload = createTweetPayload(config, finalText);

  if (options.dryRun) {
    const headers = canCreateHeaders(config) ? sanitizeHeaders(await createHeaders(config)) : undefined;

    return {
      dryRun: true,
      url: config.twitter?.createTweetUrl,
      headers,
      payload
    };
  }

  validateLiveTwitterConfig(config);

  const headers = await createHeaders(config);
  const { response, body, attempts } = await fetchWithRetry(config, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });

  const parsedBody = safeParseJson(body);

  return {
    status: response.status,
    attempts,
    tweet: summarizeTweetResult(parsedBody),
    body: parsedBody
  };
}

async function fetchWithRetry(config, request) {
  const retry = config.posting?.retry || {};
  const maxAttempts = Math.max(1, retry.attempts ?? 3);
  const baseDelayMs = retry.baseDelayMs ?? 5000;
  const maxDelayMs = retry.maxDelayMs ?? 60000;
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(request.url || config.twitter.createTweetUrl, request);
      const body = await response.text();

      if (response.ok) {
        return { response, body, attempts: attempt };
      }

      const error = new Error(`Twitter request failed: ${response.status} ${body.slice(0, 300)}`);
      error.status = response.status;
      lastError = error;

      if (!isRetryableStatus(response.status) || attempt === maxAttempts) {
        throw error;
      }
    } catch (error) {
      lastError = error;

      if (!isRetryableError(error) || attempt === maxAttempts) {
        throw addAttemptInfo(error, attempt);
      }
    }

    await sleep(getRetryDelayMs(attempt, baseDelayMs, maxDelayMs));
  }

  throw lastError;
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

function isRetryableError(error) {
  return !error.status || isRetryableStatus(error.status);
}

function addAttemptInfo(error, attempts) {
  error.message = `${error.message} (after ${attempts} attempts)`;
  return error;
}

function getRetryDelayMs(attempt, baseDelayMs, maxDelayMs) {
  const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  const jitter = Math.floor(Math.random() * Math.min(1000, backoff));
  return backoff + jitter;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function summarizeTweetResult(body) {
  const result = body?.data?.create_tweet?.tweet_results?.result;
  const legacy = result?.legacy;
  const user = result?.core?.user_results?.result?.legacy;
  const id = result?.rest_id || legacy?.id_str;
  const screenName = user?.screen_name;

  if (!result || !legacy || !id) {
    return undefined;
  }

  return {
    id,
    text: legacy.full_text,
    createdAt: legacy.created_at,
    lang: legacy.lang,
    author: screenName ? `@${screenName}` : undefined,
    url: screenName ? `https://x.com/${screenName}/status/${id}` : `https://x.com/i/web/status/${id}`
  };
}

function safeParseJson(body) {
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}
