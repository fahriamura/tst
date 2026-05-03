import { createAccountsTable, getDatabaseFile, listAccounts, openAccountDatabase } from '../accountStore.js';
import { loadConfig } from '../config.js';

export async function accountsListCommand(args) {
  const config = await loadConfig(args.config);
  const db = openAccountDatabase(getDatabaseFile(config));

  try {
    createAccountsTable(db);
    for (const line of formatAccountsList(listAccounts(db))) {
      console.log(line);
    }
  } finally {
    db.close();
  }
}

export function formatAccountsList(accounts) {
  if (accounts.length === 0) {
    return ['Accounts:', '(none)'];
  }

  return [
    'Accounts:',
    ...accounts.map((account) => `- ${account.id} enabled=${account.enabled !== false} language=${account.auth.language || 'en'} autopost=${account.autopost?.enabled === true}`)
  ];
}
