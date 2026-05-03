import { loadConfig } from '../config.js';
import { scheduleRunCommand } from './schedule-run.js';
import { sleep } from '../sleep.js';

export async function scheduleWatchCommand(args) {
  const config = await loadConfig(args.config);
  const intervalSeconds = Number(args.interval || config.posting?.watchIntervalSeconds || 60);
  const intervalMs = Math.max(10, intervalSeconds) * 1000;

  console.log(`Watching schedule every ${intervalMs / 1000}s. Press Ctrl+C to stop.`);

  while (true) {
    await scheduleRunCommand(args);
    await sleep(intervalMs);
  }
}
