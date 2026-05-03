import { createAccountConfig, findAccount, loadConfig, validateAccountsConfig } from '../config.js';
import { printFriendshipResult } from '../output.js';
import { createFriendship } from '../twitterClient.js';

export async function followCommand(args) {
  const config = await loadConfig(args.config);
  validateAccountsConfig(config);
  const account = args.account ? findAccount(config, args.account) : config.accounts.find((candidate) => candidate.enabled !== false);

  if (!account) {
    throw new Error('No enabled account found. Use --account <id> or enable an account in config.');
  }

  const accountConfig = createAccountConfig(config, account);
  const dryRun = args.live ? false : args['dry-run'] || accountConfig.posting?.dryRunDefault !== false;
  const result = await createFriendship(accountConfig, resolveFriendshipCommandTarget(args), {
    dryRun,
    accountId: account.id
  });

  printFriendshipResult(result, { verbose: args.verbose });
}

export function resolveFriendshipCommandTarget(args) {
  return {
    userId: args['user-id'],
    username: args.username || args['screen-name']
  };
}
