import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { fetchTwitterDefaults } from '../twitterDefaults.js';

const DEFAULT_CONFIG = 'config.local.json';
const EXAMPLE_CONFIG = 'config.example.json';

export async function configUpdateCommand(args) {
  const configPath = args.config || DEFAULT_CONFIG;
  const config = await readOrCreateConfig(configPath);
  const defaults = await fetchTwitterDefaults();

  config.auth ||= {};
  config.twitter ||= {};
  config.transactionId ||= { enabled: true };

  config.auth.bearerToken = defaults.bearerToken;
  config.twitter.createTweetUrl = defaults.createTweetUrl;
  config.twitter.queryId = defaults.queryId;
  config.twitter.features = defaults.features;
  config.twitter.fieldToggles = defaults.fieldToggles;

  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  console.log(`Updated ${configPath}`);
  console.log(`CreateTweet queryId: ${defaults.queryId}`);
  console.log(`Features: ${Object.keys(defaults.features).length}`);
  console.log('Bearer token: updated');
}

async function readOrCreateConfig(configPath) {
  try {
    const raw = await readFile(configPath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      if (error instanceof SyntaxError) {
        throw new Error(`Config file is not valid JSON: ${configPath}`);
      }
      throw error;
    }

    await copyFile(EXAMPLE_CONFIG, configPath);
    const raw = await readFile(configPath, 'utf8');
    return JSON.parse(raw);
  }
}
