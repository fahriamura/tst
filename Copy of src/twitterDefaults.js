const X_HOME_URL = 'https://x.com';
const OPENAPI_URL = 'https://raw.githubusercontent.com/fa0311/twitter-openapi/main/dist/docs/openapi-3.0.yaml';

export async function fetchTwitterDefaults() {
  const [bearerToken, createTweet] = await Promise.all([
    fetchBearerToken(),
    fetchCreateTweetDefaults()
  ]);

  return {
    bearerToken,
    createTweetUrl: `https://x.com/i/api/graphql/${createTweet.queryId}/CreateTweet`,
    queryId: createTweet.queryId,
    features: createTweet.features,
    fieldToggles: createTweet.fieldToggles
  };
}

export async function fetchBearerToken() {
  const home = await fetchText(X_HOME_URL);
  const scriptUrl = findMainScriptUrl(home);
  const script = await fetchText(scriptUrl);
  const match = script.match(/Bearer\s+([A-Za-z0-9%._-]+)/);

  if (!match) {
    throw new Error('Bearer token not found in X web bundle.');
  }

  return match[1];
}

export async function fetchCreateTweetDefaults() {
  const yaml = await fetchText(OPENAPI_URL);
  const block = extractCreateTweetBlock(yaml);
  const queryId = extractFirstMatch(block, /name:\s*pathQueryId[\s\S]*?default:\s*([^\s]+)/);

  if (!queryId) {
    throw new Error('CreateTweet queryId not found in OpenAPI spec.');
  }

  return {
    queryId,
    features: extractFeatureDefaults(block),
    fieldToggles: {}
  };
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0'
    }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status}`);
  }

  return response.text();
}

function findMainScriptUrl(html) {
  const matches = [...html.matchAll(/https:\/\/abs\.twimg\.com\/responsive-web\/client-web\/main\.[^"']+?\.js/g)];
  const scriptUrl = matches.at(-1)?.[0];

  if (!scriptUrl) {
    throw new Error('Main X web bundle URL not found.');
  }

  return scriptUrl;
}

function extractCreateTweetBlock(yaml) {
  const start = yaml.indexOf('  /graphql/{pathQueryId}/CreateTweet:');
  if (start === -1) {
    throw new Error('CreateTweet endpoint not found in OpenAPI spec.');
  }

  const rest = yaml.slice(start);
  const nextPath = rest.slice(1).search(/\n  \/[^\n]+:/);
  return nextPath === -1 ? rest : rest.slice(0, nextPath + 1);
}

function extractFeatureDefaults(block) {
  const featuresStart = block.indexOf('                features:');
  const queryIdStart = block.indexOf('                queryId:');

  if (featuresStart === -1 || queryIdStart === -1 || queryIdStart <= featuresStart) {
    return {};
  }

  const featuresBlock = block.slice(featuresStart, queryIdStart);
  const features = {};
  const regex = /                    ([A-Za-z0-9_]+):\n(?:.*\n)*?                      default:\s*(true|false)/g;
  let match;

  while ((match = regex.exec(featuresBlock)) !== null) {
    features[match[1]] = match[2] === 'true';
  }

  return features;
}

function extractFirstMatch(text, regex) {
  return text.match(regex)?.[1] || '';
}
