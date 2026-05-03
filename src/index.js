import { parseArgs, printHelp } from './args.js';
import { accountsDisableCommand, accountsEnableCommand } from './commands/accounts-enable.js';
import { accountsListCommand } from './commands/accounts-list.js';
import { autofollowCommand } from './commands/autofollow.js';
import { autopostCommand } from './commands/autopost.js';
import { configAddAccountCommand } from './commands/config-add-account.js';
import { configUpdateCommand } from './commands/config-update.js';
import { dbImportConfigCommand } from './commands/db-import-config.js';
import { dbInitCommand } from './commands/db-init.js';
import { followCommand } from './commands/follow.js';
import { generateCommand } from './commands/generate.js';
import { postCommand } from './commands/post.js';
import { mutualFollowCommand } from './commands/mutual-follow.js';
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
    case 'config:add-account':
      await configAddAccountCommand(args);
      break;
    case 'db:init':
      await dbInitCommand(args);
      break;
    case 'db:import-config':
      await dbImportConfigCommand(args);
      break;
    case 'accounts:list':
      await accountsListCommand(args);
      break;
    case 'accounts:enable':
      await accountsEnableCommand(args);
      break;
    case 'accounts:disable':
      await accountsDisableCommand(args);
      break;
    case 'autopost':
      await autopostCommand(args);
      break;
    case 'autofollow':
      await autofollowCommand(args);
      break;
    case 'mutual-follow':
      await mutualFollowCommand(args);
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
