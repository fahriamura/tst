import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  countFollowAttemptsByAccount,
  createFollowEdgesTable,
  getDatabaseFile,
  getFollowEdge,
  openAccountDatabase,
  resetFollowEdges,
  upsertFollowEdge
} from '../accountStore.js';
import { createAccountConfig, getAccounts, loadConfig, validateAccountsConfig } from '../config.js';
import { sleep } from '../sleep.js';
import { createFriendship } from '../twitterClient.js';

const DEFAULT_MIN_DELAY_SECONDS = 20;
const DEFAULT_MAX_DELAY_SECONDS = 60;

export async function mutualFollowCommand(args) {
  const config = await loadConfig(args.config);
  validateAccountsConfig(config);

  const accounts = resolveAccounts(getAccounts(config), args);
  if (accounts.length < 2) {
    throw new Error('Need at least 2 enabled accounts for mutual-follow.');
  }

  const dryRun = args.live ? false : true;
  const minDelaySeconds = Number(args['min-delay-seconds'] ?? DEFAULT_MIN_DELAY_SECONDS);
  const maxDelaySeconds = Number(args['max-delay-seconds'] ?? DEFAULT_MAX_DELAY_SECONDS);
  const limit = args.limit ? Math.max(0, Number(args.limit)) : Infinity;
  const maxPerAccount = args['max-per-account'] ? Math.max(0, Number(args['max-per-account'])) : Infinity;
  const sinceHours = args['since-hours'] ? Math.max(0, Number(args['since-hours'])) : 24;
  const shuffle = args.shuffle !== false && args.shuffle !== 'false';
  const includeSelf = args['include-self'] === true || args['include-self'] === 'true';
  const includeDone = args['include-done'] === true || args['include-done'] === 'true';
  const stopOnError = args['stop-on-error'] === true || args['stop-on-error'] === 'true';
  const logFile = args['log-file'] || path.join('logs', `mutual-follow-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);

  if (!Number.isFinite(minDelaySeconds) || !Number.isFinite(maxDelaySeconds) || minDelaySeconds < 0 || maxDelaySeconds < 0 || minDelaySeconds > maxDelaySeconds) {
    throw new Error('Invalid delay range. Use --min-delay-seconds <= --max-delay-seconds.');
  }

  const db = openAccountDatabase(getDatabaseFile(config));
  createFollowEdgesTable(db);
  if (args['reset-state']) {
    const deleted = resetFollowEdges(db, accounts.map((account) => account.id));
    console.log(`Reset follow state rows: ${deleted}`);
  }

  const sinceIso = new Date(Date.now() - sinceHours * 60 * 60 * 1000).toISOString();
  const attemptedByAccount = new Map(accounts.map((account) => [
    account.id,
    countFollowAttemptsByAccount(db, account.id, sinceIso)
  ]));
  const pairs = buildPairs(accounts, { includeSelf, shuffle })
    .filter(({ from, to }) => shouldIncludePair(db, from, to, { includeDone }))
    .filter(({ from }) => {
      const current = attemptedByAccount.get(from.id) || 0;
      if (current >= maxPerAccount) return false;
      attemptedByAccount.set(from.id, current + 1);
      return true;
    })
    .slice(0, limit);
  ensureParentDir(logFile);
  const log = createWriteStream(logFile, { flags: 'a' });

  console.log(`${dryRun ? 'Mutual-follow dry run' : 'Mutual-follow live'} starting.`);
  console.log(`Accounts: ${accounts.length} | Pending pairs: ${pairs.length} | Delay: ${minDelaySeconds}-${maxDelaySeconds}s | maxPerAccount=${formatLimit(maxPerAccount)}/${sinceHours}h | Log: ${logFile}`);
  if (!includeDone) console.log('Skipping pairs already marked followed in SQLite follow_edges.');
  if (dryRun) console.log('Use --live to actually send follow requests.');

  let ok = 0;
  let failed = 0;
  let skipped = 0;

  try {
    for (let index = 0; index < pairs.length; index += 1) {
      const { from, to } = pairs[index];
      const entry = {
        ts: new Date().toISOString(),
        index: index + 1,
        total: pairs.length,
        from: from.id,
        to: to.id,
        dryRun
      };

      try {
        const accountConfig = createAccountConfig(config, from);
        const result = await createFriendship(accountConfig, { username: to.id }, {
          dryRun,
          accountId: from.id
        });
        entry.status = result.status || 'dry-run';
        entry.target = result.target;
        entry.user = result.user;
        ok += 1;
        if (!dryRun) {
          upsertFollowEdge(db, {
            fromAccount: from.id,
            toAccount: to.id,
            status: 'followed',
            twitterStatus: result.status,
            lastFollowAttemptAt: entry.ts
          });
        }
        console.log(`[${index + 1}/${pairs.length}] ${from.id} -> ${to.id}: ${entry.status}`);
      } catch (error) {
        failed += 1;
        entry.error = error.message;
        if (!dryRun) {
          upsertFollowEdge(db, {
            fromAccount: from.id,
            toAccount: to.id,
            status: error.status === 429 ? 'rate_limited' : 'error',
            twitterStatus: error.status,
            lastError: error.message,
            lastFollowAttemptAt: entry.ts
          });
        }
        console.log(`[${index + 1}/${pairs.length}] ${from.id} -> ${to.id}: ERROR ${error.message}`);
        if (stopOnError) {
          log.write(`${JSON.stringify(entry)}\n`);
          throw error;
        }
      }

      log.write(`${JSON.stringify(entry)}\n`);

      if (!dryRun && index < pairs.length - 1) {
        const delayMs = randomDelayMs(minDelaySeconds, maxDelaySeconds);
        console.log(`  waiting ${Math.round(delayMs / 1000)}s...`);
        await sleep(delayMs);
      }
    }
  } finally {
    db.close();
    await new Promise((resolve) => log.end(resolve));
  }

  console.log(`Done. ok=${ok} failed=${failed} skipped=${skipped} log=${logFile}`);
}

function resolveAccounts(allAccounts, args) {
  const enabled = allAccounts.filter((account) => account.enabled !== false);
  const idsArg = args.accounts || args.account;
  if (!idsArg) return enabled;

  const ids = String(idsArg).split(',').map((id) => id.trim()).filter(Boolean);
  const byId = new Map(enabled.map((account) => [account.id, account]));
  return ids.map((id) => {
    const account = byId.get(id);
    if (!account) throw new Error(`Unknown or disabled account: ${id}`);
    return account;
  });
}

function buildPairs(accounts, options) {
  const pairs = [];
  for (const from of accounts) {
    for (const to of accounts) {
      if (!options.includeSelf && from.id === to.id) continue;
      pairs.push({ from, to });
    }
  }
  return options.shuffle ? shuffleArray(pairs) : pairs;
}

function shouldIncludePair(db, from, to, options) {
  if (options.includeDone) return true;
  const edge = getFollowEdge(db, from.id, to.id);
  return edge?.status !== 'followed';
}

function formatLimit(value) {
  return value === Infinity ? 'unlimited' : String(value);
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randomDelayMs(minSeconds, maxSeconds) {
  const min = Math.floor(minSeconds * 1000);
  const max = Math.floor(maxSeconds * 1000);
  return min + Math.floor(Math.random() * (max - min + 1));
}

function ensureParentDir(file) {
  const dir = path.dirname(file);
  if (dir && dir !== '.' && !existsSync(dir)) mkdirSync(dir, { recursive: true });
}
