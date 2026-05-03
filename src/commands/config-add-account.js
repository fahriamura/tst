import { readFile } from 'node:fs/promises';
import { createAccountsTable, getDatabaseFile, insertAccount, openAccountDatabase } from '../accountStore.js';
import { loadConfig } from '../config.js';

export function buildAccount(input) {
  const username = normalizeUsername(input.username);
  const id = input.id || username;
  const language = input.language || 'en';

  if (!username || !input.authToken || !input.ct0) {
    throw new Error('Provide username, auth-token, and ct0.');
  }

  return {
    id,
    enabled: true,
    auth: {
      cookie: `auth_token=${input.authToken}; ct0=${input.ct0}`,
      csrfToken: input.ct0,
      language
    },
    contentProfile: createDefaultContentProfile(language),
    autopost: {
      enabled: false,
      minMinutes: 180,
      maxMinutes: 600,
      maxPostsPerDay: 4,
      activeHours: {
        start: '08:00',
        end: '23:00'
      },
      postImmediatelyOnStart: false
    }
  };
}

export function parseAccountFile(raw) {
  return raw
    .split(/\r?\n/)
    .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
    .filter((entry) => entry.line)
    .map(({ line, lineNumber }) => {
      const parts = line.split('|').map((part) => part.trim());

      if (parts.length !== 3 || parts.some((part) => !part)) {
        throw new Error(`Invalid account file line ${lineNumber}. Expected username|auth_token|ct0.`);
      }

      const [username, authToken, ct0] = parts;
      return { lineNumber, username, authToken, ct0 };
    });
}

export async function addAccountsToDatabase(config, accountInputs, options = {}) {
  const db = openAccountDatabase(getDatabaseFile(config));
  const added = [];
  const skippedDuplicates = [];

  try {
    createAccountsTable(db);

    for (const input of accountInputs) {
      const account = buildAccount(input);

      if (insertAccount(db, account)) {
        added.push(account.id);
      } else if (options.single) {
        throw new Error(`Account already exists: ${account.id}`);
      } else {
        skippedDuplicates.push(account.id);
      }
    }
  } finally {
    db.close();
  }

  return { added, skippedDuplicates };
}

export async function configAddAccountCommand(args) {
  const config = await loadConfig(args.config);
  const { inputs, single } = await resolveAccountInputs(args);
  const result = await addAccountsToDatabase(config, inputs, { single });
  const databaseFile = getDatabaseFile(config);

  if (single) {
    console.log('Account added.');
    console.log(`Database: ${databaseFile}`);
    console.log(`Account: ${result.added[0]}`);
    console.log('Autopost: disabled');
    return;
  }

  console.log('Accounts imported.');
  console.log(`Database: ${databaseFile}`);
  console.log(`Added: ${result.added.length}`);
  console.log(`Skipped duplicates: ${result.skippedDuplicates.length}`);
  console.log('Autopost: disabled');
}

export async function resolveAccountInputs(args) {
  const hasFile = Boolean(args.file);
  const hasSingleInput = Boolean(args.username || args['auth-token'] || args.ct0 || args.id);

  if (hasFile && hasSingleInput) {
    throw new Error('Use either --file or --username --auth-token --ct0, not both.');
  }

  if (hasFile) {
    const raw = await readFile(args.file, 'utf8');
    const language = args.language || 'en';
    return {
      inputs: parseAccountFile(raw).map((entry) => ({ ...entry, language })),
      single: false
    };
  }

  return {
    inputs: [{
      id: args.id,
      username: args.username,
      authToken: args['auth-token'],
      ct0: args.ct0,
      language: args.language || 'en'
    }],
    single: true
  };
}

function normalizeUsername(username) {
  return username?.trim().replace(/^@/, '');
}

function createDefaultContentProfile(language) {
  return {
    persona: 'A personal account sharing short, natural thoughts about productivity, small habits, focus, and calmer work.',
    language,
    style: 'soft motivation',
    tone: 'natural, warm, reflective, grounded, not preachy',
    niches: [
      'productive work without burnout',
      'small consistent habits',
      'focus and light discipline',
      'growth mindset',
      'protecting energy while working'
    ],
    avoid: [
      'sounding like an ad',
      'excessive hashtags',
      'excessive emojis',
      'overhyped claims',
      'aggressive CTA',
      'long threads',
      "generic openings like In today's digital world or Did you know"
    ]
  };
}
