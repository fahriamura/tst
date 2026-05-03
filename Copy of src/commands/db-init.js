import { createAccountsTable, getDatabaseFile, openAccountDatabase } from '../accountStore.js';
import { loadConfig } from '../config.js';

export async function dbInitCommand(args) {
  const config = await loadConfig(args.config);
  const databaseFile = getDatabaseFile(config);
  const db = openAccountDatabase(databaseFile);

  try {
    createAccountsTable(db);
  } finally {
    db.close();
  }

  console.log('Database initialized.');
  console.log(`Database: ${databaseFile}`);
}
