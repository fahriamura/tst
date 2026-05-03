import { validateLlmConfig } from './config.js';
import { validateTweetText } from './validation.js';

function buildPrompt(template, input, config) {
  const profile = config.contentProfile || {};
  const values = {
    input,
    persona: profile.persona || '',
    style: profile.style || 'natural',
    tone: profile.tone || 'natural',
    language: profile.language || 'id',
    niches: formatList(profile.niches),
    avoid: formatList(profile.avoid),
    date: new Date().toISOString().slice(0, 10)
  };

  return Object.entries(values).reduce(
    (prompt, [key, value]) => prompt.replaceAll(`{{${key}}}`, value),
    template
  );
}

function formatList(value) {
  if (Array.isArray(value)) return value.join(', ');
  return value || '';
}

function extractText(data) {
  const choice = data.choices?.[0];

  if (choice?.message?.content) return choice.message.content;
  if (choice?.text) return choice.text;
  if (data.output_text) return data.output_text;
  if (typeof data.text === 'string') return data.text;

  throw new Error('LLM response did not include generated text.');
}

export async function generateTopic(config) {
  validateLlmConfig(config);

  const template = config.llm.topicPromptTemplate || 'Buat satu topik tweet pendek. Output hanya topik.';
  const topic = await requestLlm(config, buildPrompt(template, '', config), {
    maxTokens: config.llm.topicMaxTokens ?? 60,
    temperature: config.llm.topicTemperature ?? config.llm.temperature ?? 0.85
  });

  return cleanGeneratedText(topic);
}

export async function generateTweet(config, input, options = {}) {
  validateLlmConfig(config);

  const prompt = buildPrompt(config.llm.promptTemplate, input, config);
  const text = await requestLlm(config, prompt, {
    maxTokens: config.llm.maxTokens ?? 120,
    temperature: config.llm.temperature ?? 0.85
  });

  return validateTweetText(cleanGeneratedText(text), options.maxLength);
}

async function requestLlm(config, prompt, options) {
  const retry = config.llm.retry || config.posting?.retry || {};
  const maxAttempts = Math.max(1, retry.attempts ?? 3);
  const baseDelayMs = retry.baseDelayMs ?? 5000;
  const maxDelayMs = retry.maxDelayMs ?? 60000;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(config.llm.baseUrl, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.llm.apiKey}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          model: config.llm.model,
          messages: [
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: options.temperature,
          max_tokens: options.maxTokens
        })
      });

      if (response.ok) {
        return extractText(await response.json());
      }

      const body = await response.text();
      const error = new Error(`LLM request failed: ${response.status} ${body.slice(0, 300)}`);
      error.status = response.status;

      if (!isRetryableStatus(response.status) || attempt === maxAttempts) {
        throw addAttemptInfo(error, attempt);
      }
    } catch (error) {
      if (!isRetryableError(error) || attempt === maxAttempts) {
        throw addAttemptInfo(error, attempt);
      }
    }

    await sleep(getRetryDelayMs(attempt, baseDelayMs, maxDelayMs));
  }
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

function isRetryableError(error) {
  return !error.status || isRetryableStatus(error.status);
}

function addAttemptInfo(error, attempts) {
  if (!error.message.includes('after ')) {
    error.message = `${error.message} (after ${attempts} attempts)`;
  }

  return error;
}

function getRetryDelayMs(attempt, baseDelayMs, maxDelayMs) {
  const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  const jitter = Math.floor(Math.random() * Math.min(1000, backoff));
  return backoff + jitter;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanGeneratedText(text) {
  return text
    .trim()
    .replace(/^```(?:text)?/i, '')
    .replace(/```$/i, '')
    .trim()
    .replace(/^"|"$/g, '')
    .trim();
}
