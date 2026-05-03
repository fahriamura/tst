import {
  appendAutopostHistory,
  countSuccessfulPostsToday,
  getAccountNextRunAt,
  readAutopostHistory
} from '../autopostHistory.js';
import {
  createAccountConfig,
  findAccount,
  getEnabledAutopostAccounts,
  getMaxTweetLength,
  loadConfig,
  validateAccountAutopostConfig,
  validateAccountsConfig
} from '../config.js';
import { generateTopic, generateTweet } from '../llmClient.js';
import { printAutopostEvent, printAutopostEvents, printInfo, summarizePostResult } from '../output.js';
import { sleep } from '../sleep.js';
import { createTweet } from '../twitterClient.js';

export async function autopostCommand(args) {
  const config = await loadConfig(args.config);
  validateAccountsConfig(config);
  const options = resolveGlobalOptions(config, args);

  if (args.once) {
    const events = await runDueAutopostAccounts(config, options, { once: true });
    printAutopostEvent(events[0], { verbose: args.verbose });
    return;
  }

  printInfo('Autopost running.', {
    Mode: options.dryRun ? 'dry-run' : 'live',
    History: options.historyFile,
    Account: options.accountId || 'all'
  });

  while (true) {
    const events = await runDueAutopostAccounts(config, options, { once: false });
    printAutopostEvents(events, { verbose: args.verbose });
    const waitMs = getWatcherWaitMs(events.at(-1));
    await sleep(waitMs);
  }
}

async function runDueAutopostAccounts(config, options, runOptions) {
  const history = await readAutopostHistory(options.historyFile);
  const now = new Date();
  const accounts = getRunnableAccounts(config, options);
  const dueAccounts = accounts.filter((account) => isAccountDue(history, account, now));

  if (dueAccounts.length === 0) {
    return [createNoDueAccountsEntry(accounts, history, options, now)];
  }

  const events = [];

  for (const account of dueAccounts) {
    events.push(await runAutopostCycle(config, account, options, history, now));

    if (runOptions.once) break;
  }

  return events;
}

function getRunnableAccounts(config, options) {
  if (options.accountId) {
    const account = findAccount(config, options.accountId);
    validateAccountAutopostConfig(account);
    return account.enabled === false ? [] : [account];
  }

  return getEnabledAutopostAccounts(config);
}

function isAccountDue(history, account, now) {
  if (account.autopost?.postImmediatelyOnStart && !getAccountNextRunAt(history, account.id)) {
    return true;
  }

  const nextRunAt = getAccountNextRunAt(history, account.id);
  return !nextRunAt || new Date(nextRunAt) <= now;
}

async function runAutopostCycle(config, account, options, history, now) {
  const accountOptions = resolveAccountOptions(account, options);
  const accountConfig = createAccountConfig(config, account);

  if (!isWithinActiveHours(now, accountOptions.activeHours)) {
    const skipped = createSkippedEntry('outside_active_hours', account, accountOptions, getNextActiveWindowStart(now, accountOptions.activeHours));
    await appendAutopostHistory(options.historyFile, skipped);
    return skipped;
  }

  if (countSuccessfulPostsToday(history, now, account.id) >= accountOptions.maxPostsPerDay) {
    const skipped = createSkippedEntry('max_posts_per_day_reached', account, accountOptions, getNextDayActiveWindowStart(now, accountOptions.activeHours));
    await appendAutopostHistory(options.historyFile, skipped);
    return skipped;
  }

  const nextRunAt = new Date(now.getTime() + getRandomDelayMs(accountOptions)).toISOString();

  try {
    const topic = await withStep('generate_topic', () => generateTopic(accountConfig));
    const text = await withStep('generate_tweet', () => generateTweet(accountConfig, topic, { maxLength: getMaxTweetLength(accountConfig) }));
    const postResult = await withStep('create_tweet', () => createTweet(accountConfig, text, {
      dryRun: accountOptions.dryRun,
      maxLength: getMaxTweetLength(accountConfig)
    }));
    const entry = {
      id: createAutopostId(),
      accountId: account.id,
      createdAt: new Date().toISOString(),
      dryRun: accountOptions.dryRun,
      topic,
      generatedText: text,
      post: summarizePostResult(postResult),
      nextRunAt
    };

    await appendAutopostHistory(options.historyFile, entry);
    return entry;
  } catch (error) {
    const entry = {
      id: createAutopostId(),
      accountId: account.id,
      createdAt: new Date().toISOString(),
      dryRun: accountOptions.dryRun,
      error: {
        message: error.message,
        at: new Date().toISOString()
      },
      nextRunAt
    };

    await appendAutopostHistory(options.historyFile, entry);
    return entry;
  }
}

function resolveGlobalOptions(config, args) {
  return {
    accountId: args.account,
    historyFile: args.history || config.autopost?.historyFile || 'autopost-history.local.json',
    dryRun: args.live ? false : args['dry-run'] || config.posting?.dryRunDefault !== false,
    minMinutes: args['min-minutes'] ? Number(args['min-minutes']) : undefined,
    maxMinutes: args['max-minutes'] ? Number(args['max-minutes']) : undefined
  };
}

function resolveAccountOptions(account, options) {
  const autopost = account.autopost || {};
  const minMinutes = Number(options.minMinutes ?? autopost.minMinutes);
  const maxMinutes = Number(options.maxMinutes ?? autopost.maxMinutes);

  if (!Number.isFinite(minMinutes) || !Number.isFinite(maxMinutes) || minMinutes <= 0 || maxMinutes <= 0 || maxMinutes < minMinutes) {
    throw new Error(`Invalid autopost minute range for account ${account.id}. Ensure 0 < min-minutes <= max-minutes.`);
  }

  return {
    minMinutes,
    maxMinutes,
    maxPostsPerDay: Number(autopost.maxPostsPerDay ?? 4),
    activeHours: autopost.activeHours || { start: '08:00', end: '23:00' },
    postImmediatelyOnStart: Boolean(autopost.postImmediatelyOnStart),
    dryRun: options.dryRun
  };
}

function getRandomDelayMs(options) {
  const minMs = options.minMinutes * 60 * 1000;
  const maxMs = options.maxMinutes * 60 * 1000;
  return Math.floor(minMs + Math.random() * (maxMs - minMs));
}

function isWithinActiveHours(now, activeHours) {
  const start = parseHourMinute(activeHours.start || '00:00');
  const end = parseHourMinute(activeHours.end || '23:59');
  const current = now.getHours() * 60 + now.getMinutes();

  if (start <= end) {
    return current >= start && current <= end;
  }

  return current >= start || current <= end;
}

function getNextActiveWindowStart(now, activeHours) {
  const start = parseHourMinute(activeHours.start || '00:00');
  const end = parseHourMinute(activeHours.end || '23:59');
  const current = now.getHours() * 60 + now.getMinutes();
  const next = new Date(now);
  next.setSeconds(0, 0);

  if (start <= end && current < start) {
    setLocalMinutes(next, start);
    return next.toISOString();
  }

  if (start > end && (current >= start || current <= end)) {
    return now.toISOString();
  }

  next.setDate(next.getDate() + 1);
  setLocalMinutes(next, start);
  return next.toISOString();
}

function getNextDayActiveWindowStart(now, activeHours) {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  next.setSeconds(0, 0);
  setLocalMinutes(next, parseHourMinute(activeHours.start || '00:00'));
  return next.toISOString();
}

function setLocalMinutes(date, minutes) {
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
}

function parseHourMinute(value) {
  const [hour, minute] = value.split(':').map(Number);

  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Invalid active hour value: ${value}`);
  }

  return hour * 60 + minute;
}

function createSkippedEntry(reason, account, options, nextRunAt) {
  return {
    id: createAutopostId(),
    accountId: account.id,
    createdAt: new Date().toISOString(),
    dryRun: options.dryRun,
    skipped: true,
    reason,
    nextRunAt
  };
}

function createNoDueAccountsEntry(accounts, history, options, now) {
  const nextRunAt = accounts
    .map((account) => getAccountNextRunAt(history, account.id))
    .filter(Boolean)
    .sort()[0];

  return {
    id: createAutopostId(),
    accountId: options.accountId,
    createdAt: now.toISOString(),
    dryRun: options.dryRun,
    skipped: true,
    reason: accounts.length === 0 ? 'no_enabled_accounts' : 'no_due_accounts',
    nextRunAt
  };
}

function getWatcherWaitMs(event) {
  if (!event.nextRunAt) return 60 * 1000;
  const delayMs = new Date(event.nextRunAt).getTime() - Date.now();
  return Math.max(60 * 1000, Math.min(delayMs, 15 * 60 * 1000));
}

async function withStep(step, action) {
  try {
    return await action();
  } catch (error) {
    error.message = `${step}: ${error.message}`;
    throw error;
  }
}

function createAutopostId() {
  return `autopost-${new Date().toISOString().replace(/[:.]/g, '-')}`;
}
