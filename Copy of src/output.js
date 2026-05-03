export function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

export function printInfo(title, fields = {}) {
  console.log(title);

  for (const [label, value] of Object.entries(fields)) {
    if (value !== undefined && value !== '') {
      console.log(`${label}: ${value}`);
    }
  }
}

export function summarizePostResult(result, options = {}) {
  if (result.dryRun) {
    const summary = {
      dryRun: true,
      url: result.url,
      tweetText: result.payload?.variables?.tweet_text
    };

    if (options.verbose) {
      summary.payload = result.payload;
    }

    return summary;
  }

  return {
    status: result.status,
    attempts: result.attempts,
    tweet: result.tweet
  };
}

export function printPostResult(result, options = {}) {
  const summary = summarizePostResult(result, options);

  if (options.verbose) {
    printJson(summary);
    return;
  }

  if (summary.dryRun) {
    printInfo('Dry run ready.', {
      URL: summary.url,
      Text: summary.tweetText
    });
    return;
  }

  printInfo('Tweet posted.', {
    Status: summary.status,
    Attempts: summary.attempts,
    Text: summary.tweet?.text,
    URL: summary.tweet?.url
  });
}

export function printFriendshipResult(result, options = {}) {
  if (options.verbose) {
    printJson(result);
    return;
  }

  if (result.dryRun) {
    printInfo(`${toTitleCase(result.action)} dry run ready.`, {
      Account: result.accountId,
      Target: `${result.target.type}=${result.target.value}`,
      URL: result.url
    });
    return;
  }

  printInfo(`${toTitleCase(result.action)} request sent.`, {
    Account: result.accountId,
    Status: result.status,
    Attempts: result.attempts,
    Target: result.user?.username || result.user?.id || `${result.target.type}=${result.target.value}`,
    Following: result.user?.following
  });
}

function toTitleCase(value) {
  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}

export function printGenerateResult(text, postResult, options = {}) {
  if (!postResult) {
    console.log(text);
    return;
  }

  if (options.verbose) {
    printJson({
      generatedText: text,
      post: summarizePostResult(postResult, options)
    });
    return;
  }

  console.log('Generated tweet:');
  console.log(text);
  console.log('');
  printPostResult(postResult, options);
}

export function printAutopostEvent(entry, options = {}) {
  if (options.verbose) {
    printJson(entry);
    return;
  }

  if (entry.skipped) {
    printInfo('Autopost skipped.', {
      Account: entry.accountId,
      Reason: entry.reason,
      Mode: entry.dryRun ? 'dry-run' : 'live',
      'Next run': entry.nextRunAt
    });
    return;
  }

  if (entry.error) {
    printInfo('Autopost failed.', {
      Account: entry.accountId,
      Error: entry.error.message,
      Mode: entry.dryRun ? 'dry-run' : 'live',
      'Next run': entry.nextRunAt
    });
    return;
  }

  console.log(entry.post?.dryRun ? 'Autopost dry run ready.' : 'Autopost posted.');
  console.log(`Account: ${entry.accountId}`);
  console.log(`Topic: ${entry.topic}`);
  console.log('Text:');
  console.log(entry.generatedText);

  if (entry.post?.tweet?.url) {
    console.log(`URL: ${entry.post.tweet.url}`);
  }

  if (entry.post?.attempts) {
    console.log(`Attempts: ${entry.post.attempts}`);
  }

  console.log(`Next run: ${entry.nextRunAt}`);
}

export function printAutopostEvents(entries, options = {}) {
  for (const [index, entry] of entries.entries()) {
    if (index > 0 && !options.verbose) {
      console.log('');
    }

    printAutopostEvent(entry, options);
  }
}
