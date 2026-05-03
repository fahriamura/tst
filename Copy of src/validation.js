export function validateTweetText(text, maxLength = 280) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('Tweet text cannot be empty.');
  }

  if (text.length > maxLength) {
    throw new Error(`Tweet text is too long: ${text.length}/${maxLength} characters.`);
  }

  return text.trim();
}

export function validateScheduledAt(value) {
  const date = new Date(value);

  if (!value || Number.isNaN(date.getTime())) {
    throw new Error(`Invalid scheduledAt value: ${value}`);
  }

  return date;
}
