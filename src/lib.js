import { readFile } from 'node:fs/promises';
import { createAccountConfig, findAccount, getAccounts, getMaxTweetLength, loadConfig, validateAccountsConfig } from './config.js';
import { createTweet } from './twitterClient.js';

export async function postTweet(options = {}) {
  const {
    configPath = 'config.local.json',
    accountId,
    text,
    file,
    live = false,
    dryRun,
    verbose = false
  } = options;

  const config = await loadConfig(configPath);
  validateAccountsConfig(config);

  const account = accountId
    ? findAccount(config, accountId)
    : getAccounts(config).find((candidate) => candidate.enabled !== false);

  if (!account) {
    throw new Error('No enabled account found. Provide accountId or enable an account in config.');
  }

  const accountConfig = createAccountConfig(config, account);
  const finalText = await resolveText({ text, file });
  const shouldDryRun = live ? false : dryRun ?? accountConfig.posting?.dryRunDefault !== false;
  const result = await createTweet(accountConfig, finalText, {
    dryRun: shouldDryRun,
    maxLength: getMaxTweetLength(accountConfig)
  });

  return normalizePostResult(result, {
    accountId: account.id,
    username: account.username || account.screenName || account.id,
    verbose
  });
}

export async function postTweetLive(options = {}) {
  return postTweet({ ...options, live: true });
}

async function resolveText({ text, file }) {
  if (text) return text;
  if (file) return readFile(file, 'utf8');
  throw new Error('Provide tweet text with text or file.');
}

export function normalizePostResult(result, context = {}) {
  if (result.dryRun) {
    return {
      dryRun: true,
      accountId: context.accountId,
      url: result.url,
      text: result.payload?.variables?.tweet_text,
      payload: context.verbose ? result.payload : undefined
    };
  }

  const id = result.tweet?.id || extractTweetId(result.body);
  const username = cleanUsername(result.tweet?.author || context.username);
  const url = result.tweet?.url || (id ? `https://x.com/${username || 'i/web'}/status/${id}` : undefined);

  return {
    dryRun: false,
    accountId: context.accountId,
    status: result.status,
    attempts: result.attempts,
    id,
    url,
    text: result.tweet?.text || extractTweetText(result.body),
    tweet: result.tweet,
    body: context.verbose ? result.body : undefined
  };
}

function cleanUsername(value) {
  return value ? String(value).replace(/^@/, '') : undefined;
}

export function extractTweetId(value) {
  const candidates = [];
  walk(value, (key, node) => {
    if ((key === 'rest_id' || key === 'id_str') && /^\d{10,}$/.test(String(node))) candidates.push(String(node));
  });
  return candidates[0];
}

export function extractTweetText(value) {
  let found;
  walk(value, (key, node) => {
    if (!found && (key === 'full_text' || key === 'tweet_text') && typeof node === 'string') found = node;
  });
  return found;
}

function walk(value, visit, key = '') {
  if (value === null || value === undefined) return;
  visit(key, value);
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit, key);
  } else if (typeof value === 'object') {
    for (const [childKey, child] of Object.entries(value)) walk(child, visit, childKey);
  }
}
