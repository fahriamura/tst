import { readFile } from 'node:fs/promises';
import { createAccountConfig, findAccount, getMaxTweetLength, loadConfig, validateAccountsConfig } from '../config.js';
import { printPostResult } from '../output.js';
import { createTweet } from '../twitterClient.js';

export async function postCommand(args) {
  const config = await loadConfig(args.config);
  validateAccountsConfig(config);
  const account = args.account ? findAccount(config, args.account) : config.accounts.find((candidate) => candidate.enabled !== false);

  if (!account) {
    throw new Error('No enabled account found. Use --account <id> or enable an account in config.');
  }

  const accountConfig = createAccountConfig(config, account);
  const text = await getText(args);
  const dryRun = args.live ? false : args['dry-run'] || accountConfig.posting?.dryRunDefault !== false;
  const result = await createTweet(accountConfig, text, {
    dryRun,
    maxLength: getMaxTweetLength(accountConfig)
  });

  printPostResult(result, { verbose: args.verbose });
}

async function getText(args) {
  if (args.text) return args.text;
  if (args.file) return readFile(args.file, 'utf8');
  if (args._.length > 0) return args._.join(' ');

  throw new Error('Provide tweet text with --text, --file, or positional args.');
}
