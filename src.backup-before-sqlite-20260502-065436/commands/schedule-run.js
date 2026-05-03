import { getMaxTweetLength, getMinDelayMs, getQueueFile, loadConfig } from '../config.js';
import { generateTopic, generateTweet } from '../llmClient.js';
import { getDueItems, readQueue, summarizeError, updateQueueItem, writeQueue } from '../queue.js';
import { sleep } from '../sleep.js';
import { createTweet } from '../twitterClient.js';

export async function scheduleRunCommand(args) {
  const config = await loadConfig(args.config);
  const queueFile = args.queue || getQueueFile(config);
  const queue = await readQueue(queueFile);
  const dueItems = getDueItems(queue);
  const dryRun = args.live ? false : args['dry-run'] || config.posting?.dryRunDefault !== false;
  const maxLength = getMaxTweetLength(config);
  const processed = [];

  if (dueItems.length === 0) {
    console.log('No due scheduled posts.');
    return;
  }

  for (const [index, item] of dueItems.entries()) {
    try {
      const generated = await getItemContent(config, item, maxLength);
      const result = await createTweet(config, generated.text, { dryRun, maxLength });
      const status = dryRun ? 'generated' : 'posted';
      const lastResult = summarizeResult(result);

      updateQueueItem(queue, item.id, {
        topic: generated.topic,
        text: generated.text,
        status,
        generatedAt: generated.generatedAt,
        postedAt: dryRun ? undefined : new Date().toISOString(),
        lastResult
      });

      processed.push({
        id: item.id,
        generatedTopic: generated.topicWasGenerated ? generated.topic : undefined,
        generatedText: generated.textWasGenerated ? generated.text : undefined,
        post: lastResult
      });
    } catch (error) {
      const lastError = summarizeError(error);
      updateQueueItem(queue, item.id, {
        status: 'failed',
        lastError
      });
      processed.push({
        id: item.id,
        error: lastError
      });
    }

    await writeQueue(queueFile, queue);

    if (index < dueItems.length - 1) {
      await sleep(getMinDelayMs(config));
    }
  }

  console.log(JSON.stringify({ processed }, null, 2));
}

async function getItemContent(config, item, maxLength) {
  if (item.text) {
    return {
      topic: item.topic || item.draftText || '',
      text: item.text,
      topicWasGenerated: false,
      textWasGenerated: false,
      generatedAt: item.generatedAt
    };
  }

  const shouldGenerate = item.autoGenerate ?? config.llm?.autoGenerateForScheduledPosts;
  if (!shouldGenerate) {
    throw new Error(`Queue item has no text and autoGenerate is disabled: ${item.id}`);
  }

  const topicResult = await getItemTopic(config, item);
  const text = await generateTweet(config, topicResult.topic, { maxLength });

  return {
    topic: topicResult.topic,
    text,
    topicWasGenerated: topicResult.generated,
    textWasGenerated: true,
    generatedAt: new Date().toISOString()
  };
}

async function getItemTopic(config, item) {
  const existingTopic = item.topic || item.draftText;

  if (existingTopic) {
    return {
      topic: existingTopic,
      generated: false
    };
  }

  const topic = await generateTopic(config);

  if (!topic) {
    throw new Error(`LLM generated an empty topic for queue item: ${item.id}`);
  }

  return {
    topic,
    generated: true
  };
}

function summarizeResult(result) {
  if (result.dryRun) {
    return {
      dryRun: true,
      url: result.url,
      payload: result.payload
    };
  }

  return {
    status: result.status,
    tweet: result.tweet,
    at: new Date().toISOString()
  };
}
