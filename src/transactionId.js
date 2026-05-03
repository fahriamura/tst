import { ClientTransaction, handleXMigration } from 'x-client-transaction-id';

let transaction;

export async function getTransactionId(config, requestContext = {}) {
  if (config.auth?.xClientTransactionId) {
    return config.auth.xClientTransactionId;
  }

  if (config.transactionId?.enabled === false) {
    return '';
  }

  if (!transaction) {
    const document = await handleXMigration();
    transaction = await ClientTransaction.create(document);
  }

  const method = requestContext.method || 'POST';
  const path = requestContext.path || getUrlPath(requestContext.url || config.twitter?.createTweetUrl);

  if (!path) {
    throw new Error('Cannot generate transaction ID without request path.');
  }

  return transaction.generateTransactionId(method, path);
}

function getUrlPath(url) {
  if (!url) return '';

  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}
