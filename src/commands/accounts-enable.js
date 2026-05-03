import { createAccountsTable, getDatabaseFile, openAccountDatabase, setAccountEnabled } from '../accountStore.js';
import { loadConfig } from '../config.js';

export async function accountsEnableCommand(args) {
  await setEnabled(args, true);
}

export async function accountsDisableCommand(args) {
  await setEnabled(args, false);
}

async function setEnabled(args, enabled) {
  if (!args.account) {
    throw new Error('Provide --account <id>.');
  }

  const config = await loadConfig(args.config);
  const db = openAccountDatabase(getDatabaseFile(config));

  try {
    createAccountsTable(db);
    setAccountEnabled(db, args.account, enabled);
  } finally {
    db.close();
  }

  console.log(enabled ? 'Account enabled.' : 'Account disabled.');
  console.log(`Account: ${args.account}`);
}
