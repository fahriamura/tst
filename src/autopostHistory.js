import { readFile, writeFile } from 'node:fs/promises';

export async function readAutopostHistory(historyFile) {
  try {
    const raw = await readFile(historyFile, 'utf8');
    const history = JSON.parse(raw);

    if (!Array.isArray(history)) {
      throw new Error('Autopost history file must contain a JSON array.');
    }

    return history;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }

    if (error instanceof SyntaxError) {
      throw new Error(`Autopost history file is not valid JSON: ${historyFile}`);
    }

    throw error;
  }
}

export async function appendAutopostHistory(historyFile, entry) {
  const history = await readAutopostHistory(historyFile);
  history.push(entry);
  await writeFile(historyFile, `${JSON.stringify(history, null, 2)}\n`);
  return history;
}

export function countSuccessfulPostsToday(history, now = new Date(), accountId) {
  const today = toLocalDateKey(now);

  return history.filter((entry) => {
    if (accountId && entry.accountId !== accountId) return false;
    if (entry.dryRun || entry.error || !entry.post?.tweet) return false;
    return toLocalDateKey(new Date(entry.createdAt)) === today;
  }).length;
}

export function getLatestAccountEntry(history, accountId) {
  return history.findLast((entry) => entry.accountId === accountId);
}

export function getAccountNextRunAt(history, accountId) {
  return getLatestAccountEntry(history, accountId)?.nextRunAt;
}

function toLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
