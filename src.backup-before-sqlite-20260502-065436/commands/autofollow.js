import { readFile } from 'node:fs/promises';
import { createAccountConfig, findAccount, loadConfig, validateAccountsConfig } from '../config.js';
import { createFriendship } from '../twitterClient.js';

const DEFAULT_TARGETS = [
  'NaraBuildAI',
  'solana',
  'SolanaFndn',
  'meteoraAG',
  'JupiterExchange',
  'Backpack',
  'phantom',
  'MagicEden',
  'orca_so',
  'DriftProtocol',
  'KaminoFinance',
  'Tensor_HQ',
  'ZetaMarkets',
  'marginfi',
  'Sanctumso',
  'PythNetwork',
  'wormhole',
  'bonk_inu',
  'SuperteamDAO',
  'SuperteamID',
  'aeyakovenko',
  'rajgokal',
  'mertimus',
  '0xMert_',
  'lightspeedpodhq',
  'CoinDesk'
];

export async function autofollowCommand(args) {
  const config = await loadConfig(args.config);
  validateAccountsConfig(config);
  const accounts = resolveAccounts(config, args);
  const targets = await resolveTargets(args);
  const count = resolveCount(args, targets.length);
  const minDelayMs = Number(args['min-delay-seconds'] ?? 45) * 1000;
  const maxDelayMs = Number(args['max-delay-seconds'] ?? 120) * 1000;
  const dryRun = args.live ? false : args['dry-run'] || true;

  if (minDelayMs < 0 || maxDelayMs < 0 || minDelayMs > maxDelayMs) {
    throw new Error('Invalid delay range. Use --min-delay-seconds <= --max-delay-seconds.');
  }

  for (const account of accounts) {
    const accountConfig = createAccountConfig(config, account);
    const pickedTargets = sample(targets, count);
    console.log(`[${account.id}] Autofollow ${pickedTargets.length} target(s). Mode: ${dryRun ? 'dry-run' : 'live'}`);

    for (let index = 0; index < pickedTargets.length; index += 1) {
      const username = pickedTargets[index].replace(/^@/, '');
      try {
        const result = await createFriendship(accountConfig, { username }, {
          dryRun,
          accountId: account.id
        });
        console.log(`[${account.id}] ${index + 1}/${pickedTargets.length} follow @${username}: ${result.dryRun ? 'dry-run' : `status ${result.status}`}${result.user?.following !== undefined ? ` following=${result.user.following}` : ''}`);
      } catch (error) {
        console.log(`[${account.id}] ${index + 1}/${pickedTargets.length} follow @${username}: ERROR ${error.message}`);
      }

      if (index < pickedTargets.length - 1) {
        const delayMs = randomInt(minDelayMs, maxDelayMs);
        console.log(`[${account.id}] waiting ${Math.round(delayMs / 1000)}s...`);
        await sleep(delayMs);
      }
    }
  }
}

function resolveAccounts(config, args) {
  if (args.accounts) {
    return String(args.accounts).split(',').map((id) => findAccount(config, id.trim())).filter(Boolean);
  }

  if (args.account) {
    return [findAccount(config, args.account)];
  }

  throw new Error('Use --account <id> or --accounts <id1,id2>.');
}

async function resolveTargets(args) {
  let targets = [];

  if (args.targets) {
    targets.push(...String(args.targets).split(','));
  }

  if (args['targets-file']) {
    const text = await readFile(args['targets-file'], 'utf8');
    targets.push(...text.split(/\r?\n/));
  }

  if (targets.length === 0) {
    targets = DEFAULT_TARGETS;
  }

  const clean = [...new Set(targets
    .map((target) => String(target).trim().replace(/^@/, ''))
    .filter(Boolean)
    .filter((target) => /^[A-Za-z0-9_]{1,15}$/.test(target)))];

  if (clean.length === 0) {
    throw new Error('No valid targets found. Use --targets user1,user2 or --targets-file file.txt.');
  }

  return clean;
}

function resolveCount(args, max) {
  const fixed = Number(args.count);
  if (Number.isFinite(fixed) && fixed > 0) {
    return Math.min(Math.floor(fixed), max);
  }

  const min = Number(args.min ?? 10);
  const maxCount = Number(args.max ?? 15);
  if (!Number.isFinite(min) || !Number.isFinite(maxCount) || min <= 0 || maxCount <= 0 || min > maxCount) {
    throw new Error('Invalid count range. Use --min <= --max.');
  }

  return Math.min(randomInt(Math.floor(min), Math.floor(maxCount)), max);
}

function sample(items, count) {
  return [...items].sort(() => Math.random() - 0.5).slice(0, count);
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
