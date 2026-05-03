import { readFile } from 'node:fs/promises';
import {
  createAccountConfig,
  findAccount,
  getMaxTweetLength,
  getQueueFile,
  loadConfig,
  validateAccountsConfig
} from '../config.js';
import { generateTweet } from '../llmClient.js';
import { printGenerateResult, summarizePostResult } from '../output.js';
import { findQueueItem, readQueue, updateQueueItem, writeQueue } from '../queue.js';
import { createTweet } from '../twitterClient.js';

export async function generateCommand(args) {
  const config = await loadConfig(args.config);
  validateAccountsConfig(config);
  const account = args.account ? findAccount(config, args.account) : config.accounts.find((candidate) => candidate.enabled !== false);

  if (!account) {
    throw new Error('No enabled account found. Use --account <id> or enable an account in config.');
  }

  const accountConfig = createAccountConfig(config, account);
  const maxLength = getMaxTweetLength(accountConfig);

  if (args.id) {
    const queueFile = args.queue || getQueueFile(accountConfig);
    const queue = await readQueue(queueFile);
    const item = findQueueItem(queue, args.id);

    if (!item) {
      throw new Error(`Queue item not found: ${args.id}`);
    }

    const input = item.topic || item.draftText || item.text;
    if (!input) {
      throw new Error(`Queue item has no topic, draftText, or text: ${args.id}`);
    }

    const text = await generateTweet(accountConfig, input, { maxLength });
    const postResult = await maybePostGeneratedText(accountConfig, text, args, maxLength);
    updateQueueItem(queue, item.id, {
      text,
      status: postResult?.dryRun ? 'generated' : postResult ? 'posted' : 'generated',
      generatedAt: new Date().toISOString(),
      postedAt: postResult && !postResult.dryRun ? new Date().toISOString() : undefined,
      lastResult: postResult ? summarizePostResult(postResult) : undefined
    });
    await writeQueue(queueFile, queue);
    printGenerateResult(text, postResult, { verbose: args.verbose });
    return;
  }

  const input = await getInput(args);
  const text = await generateTweet(accountConfig, input, { maxLength });
  const postResult = await maybePostGeneratedText(accountConfig, text, args, maxLength);
  printGenerateResult(text, postResult, { verbose: args.verbose });
}

async function maybePostGeneratedText(config, text, args, maxLength) {
  if (!args.post) {
    return undefined;
  }

  const dryRun = args.live ? false : args['dry-run'] || config.posting?.dryRunDefault !== false;
  return createTweet(config, text, { dryRun, maxLength });
}

async function getInput(args) {
  if (args.topic) return args.topic;
  if (args.text) return args.text;
  if (args.file) return readFile(args.file, 'utf8');

  throw new Error('Provide --topic, --text, --file, or --id.');
}
