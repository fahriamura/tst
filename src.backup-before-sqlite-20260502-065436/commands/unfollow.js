import { createAccountConfig, findAccount, loadConfig, validateAccountsConfig } from '../config.js';
import { printFriendshipResult } from '../output.js';
import { destroyFriendship } from '../twitterClient.js';
import { resolveFriendshipCommandTarget } from './follow.js';

export async function unfollowCommand(args) {
  const config = await loadConfig(args.config);
  validateAccountsConfig(config);
  const account = args.account ? findAccount(config, args.account) : config.accounts.find((candidate) => candidate.enabled !== false);

  if (!account) {
    throw new Error('No enabled account found. Use --account <id> or enable an account in config.');
  }

  const accountConfig = createAccountConfig(config, account);
  const dryRun = args.live ? false : args['dry-run'] || accountConfig.posting?.dryRunDefault !== false;
  const result = await destroyFriendship(accountConfig, resolveFriendshipCommandTarget(args), {
    dryRun,
    accountId: account.id
  });

  printFriendshipResult(result, { verbose: args.verbose });
}
