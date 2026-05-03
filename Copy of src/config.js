import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createAccountsTable, findAccountById, getDatabaseFile, listAccounts, openAccountDatabase } from './accountStore.js';

const DEFAULT_CONFIG_PATH = 'config.local.json';

export async function loadConfig(configPath = DEFAULT_CONFIG_PATH) {
  const fullPath = path.resolve(configPath);

  try {
    const raw = await readFile(fullPath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`Config file not found: ${configPath}. Copy config.example.json to config.local.json first.`);
    }

    if (error instanceof SyntaxError) {
      throw new Error(`Config file is not valid JSON: ${configPath}`);
    }

    throw error;
  }
}

export function validateLiveTwitterConfig(config) {
  const missing = [];

  if (!config.auth?.bearerToken) missing.push('auth.bearerToken');
  if (!config.auth?.cookie) missing.push('auth.cookie');
  if (!config.auth?.userAgent) missing.push('auth.userAgent');
  if (!getCsrfToken(config)) missing.push('auth.csrfToken or ct0 cookie');
  if (!config.twitter?.createTweetUrl || config.twitter.createTweetUrl.includes('CHANGE_ME')) {
    missing.push('twitter.createTweetUrl');
  }

  if (missing.length > 0) {
    throw new Error(`Missing live Twitter config: ${missing.join(', ')}`);
  }
}

export function validateLlmConfig(config) {
  const missing = [];

  if (!config.llm?.baseUrl) missing.push('llm.baseUrl');
  if (!config.llm?.apiKey) missing.push('llm.apiKey');
  if (!config.llm?.model) missing.push('llm.model');
  if (!config.llm?.promptTemplate) missing.push('llm.promptTemplate');

  if (missing.length > 0) {
    throw new Error(`Missing LLM config: ${missing.join(', ')}`);
  }
}

export function validateAccountsConfig(config) {
  const accounts = getAccounts(config);

  if (accounts.length === 0) {
    throw new Error('No accounts found in SQLite database. Run npm run db:import-config or npm run config:add-account first.');
  }

  for (const account of accounts) {
    if (!account.id) {
      throw new Error('Each account must define id.');
    }

    if (account.enabled === false) continue;

    if (!account.auth?.cookie) {
      throw new Error(`Missing account auth.cookie: ${account.id}`);
    }

    if (account.autopost?.enabled) {
      validateAccountAutopostConfig(account);
    }
  }
}

export function validateAccountAutopostConfig(account) {
  if (!account.contentProfile) {
    throw new Error(`Missing contentProfile for account: ${account.id}`);
  }

  const minMinutes = Number(account.autopost?.minMinutes);
  const maxMinutes = Number(account.autopost?.maxMinutes);

  if (!Number.isFinite(minMinutes) || !Number.isFinite(maxMinutes) || minMinutes <= 0 || maxMinutes <= 0) {
    throw new Error(`Invalid autopost minute range for account: ${account.id}`);
  }

  if (minMinutes > maxMinutes) {
    throw new Error(`Invalid autopost minute range for account ${account.id}: minMinutes must be <= maxMinutes.`);
  }
}

export function getAccounts(config) {
  const db = openConfiguredAccountDatabase(config);

  try {
    return listAccounts(db);
  } finally {
    db.close();
  }
}

export function getEnabledAutopostAccounts(config) {
  return getAccounts(config).filter((account) => account.enabled !== false && account.autopost?.enabled !== false);
}

export function findAccount(config, accountId) {
  const db = openConfiguredAccountDatabase(config);

  try {
    const account = findAccountById(db, accountId);

    if (!account) {
      throw new Error(`Unknown account: ${accountId}`);
    }

    return account;
  } finally {
    db.close();
  }
}

function openConfiguredAccountDatabase(config) {
  const db = openAccountDatabase(getDatabaseFile(config));
  createAccountsTable(db);
  return db;
}

export function createAccountConfig(config, account) {
  return {
    ...config,
    auth: {
      bearerToken: config.auth?.bearerToken,
      userAgent: config.auth?.userAgent || 'Mozilla/5.0',
      cookie: account.auth?.cookie,
      csrfToken: account.auth?.csrfToken,
      language: account.auth?.language
    },
    contentProfile: account.contentProfile
  };
}

export function getCsrfToken(config) {
  return config.auth?.csrfToken || getCookieValue(config.auth?.cookie, 'ct0');
}

export function getCookieValue(cookieHeader, name) {
  if (!cookieHeader || !name) return '';

  const cookies = cookieHeader.split(';').map((part) => part.trim());
  const prefix = `${name}=`;
  const match = cookies.find((cookie) => cookie.startsWith(prefix));

  if (!match) return '';

  return decodeURIComponent(match.slice(prefix.length));
}

export function getQueueFile(config) {
  return config.queueFile || 'queue.local.json';
}

export function getMaxTweetLength(config) {
  return config.posting?.maxTweetLength || 280;
}

export function getMinDelayMs(config) {
  return Math.max(0, config.posting?.minDelaySeconds || 60) * 1000;
}
