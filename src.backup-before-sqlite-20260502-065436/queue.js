import { readFile, writeFile } from 'node:fs/promises';
import { validateScheduledAt } from './validation.js';

export async function readQueue(queueFile) {
  try {
    const raw = await readFile(queueFile, 'utf8');
    const queue = JSON.parse(raw);

    if (!Array.isArray(queue)) {
      throw new Error('Queue file must contain a JSON array.');
    }

    return queue;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }

    if (error instanceof SyntaxError) {
      throw new Error(`Queue file is not valid JSON: ${queueFile}`);
    }

    throw error;
  }
}

export async function writeQueue(queueFile, queue) {
  await writeFile(queueFile, `${JSON.stringify(queue, null, 2)}\n`);
}

export function getDueItems(queue, now = new Date()) {
  return queue.filter((item) => {
    if (item.status === 'posted' || item.status === 'failed') return false;

    const scheduledAt = validateScheduledAt(item.scheduledAt);
    return scheduledAt <= now;
  });
}

export function findQueueItem(queue, id) {
  return queue.find((item) => item.id === id);
}

export function updateQueueItem(queue, id, updates) {
  const item = findQueueItem(queue, id);

  if (!item) {
    throw new Error(`Queue item not found: ${id}`);
  }

  Object.assign(item, updates, { updatedAt: new Date().toISOString() });
  return item;
}

export function summarizeError(error) {
  return {
    message: error.message,
    at: new Date().toISOString()
  };
}
