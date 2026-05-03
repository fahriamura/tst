import { createAccountsTable, getDatabaseFile, insertAccount, openAccountDatabase } from '../accountStore.js';
import { loadConfig } from '../config.js';

export async function dbImportConfigCommand(args) {
  const config = await loadConfig(args.config);
  const result = importConfigAccounts(config);

  console.log('Config accounts imported.');
  console.log(`Database: ${getDatabaseFile(config)}`);
  console.log(`Imported: ${result.imported.length}`);
  console.log(`Skipped duplicates: ${result.skippedDuplicates.length}`);
}

export function importConfigAccounts(config) {
  const db = openAccountDatabase(getDatabaseFile(config));
  const imported = [];
  const skippedDuplicates = [];

  try {
    createAccountsTable(db);

    for (const account of config.accounts || []) {
      if (insertAccount(db, account)) {
        imported.push(account.id);
      } else {
        skippedDuplicates.push(account.id);
      }
    }
  } finally {
    db.close();
  }

  return { imported, skippedDuplicates };
}
