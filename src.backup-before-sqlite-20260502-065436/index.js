import { parseArgs, printHelp } from './args.js';
import { autofollowCommand } from './commands/autofollow.js';
import { autopostCommand } from './commands/autopost.js';
import { configUpdateCommand } from './commands/config-update.js';
import { followCommand } from './commands/follow.js';
import { generateCommand } from './commands/generate.js';
import { postCommand } from './commands/post.js';
import { unfollowCommand } from './commands/unfollow.js';
import { scheduleRunCommand } from './commands/schedule-run.js';
import { scheduleWatchCommand } from './commands/schedule-watch.js';

const [command, ...rest] = process.argv.slice(2);
const args = parseArgs(rest);

try {
  switch (command) {
    case 'generate':
      await generateCommand(args);
      break;
    case 'config:update':
      await configUpdateCommand(args);
      break;
    case 'autopost':
      await autopostCommand(args);
      break;
    case 'autofollow':
      await autofollowCommand(args);
      break;
    case 'follow':
      await followCommand(args);
      break;
    case 'unfollow':
      await unfollowCommand(args);
      break;
    case 'post':
      await postCommand(args);
      break;
    case 'schedule:run':
      await scheduleRunCommand(args);
      break;
    case 'schedule:watch':
      await scheduleWatchCommand(args);
      break;
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      break;
    default:
      throw new Error(`Unknown command: ${command}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
