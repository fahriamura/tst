import Database from 'better-sqlite3';

const DEFAULT_DATABASE_FILE = 'automation-tweet.local.db';

export function getDatabaseFile(config = {}) {
  return config.database?.file || DEFAULT_DATABASE_FILE;
}

export function openAccountDatabase(databaseFile) {
  return new Database(databaseFile);
}

export function createAccountsTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      cookie TEXT NOT NULL,
      csrf_token TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      persona TEXT NOT NULL DEFAULT '',
      style TEXT NOT NULL DEFAULT 'soft motivation',
      tone TEXT NOT NULL DEFAULT 'natural, warm, grounded',
      niches TEXT NOT NULL DEFAULT 'productivity, small habits, focus, calm work',
      avoid TEXT NOT NULL DEFAULT 'ads, excessive hashtags, aggressive CTA',
      autopost_enabled INTEGER NOT NULL DEFAULT 0,
      autopost_min_minutes INTEGER NOT NULL DEFAULT 180,
      autopost_max_minutes INTEGER NOT NULL DEFAULT 600,
      autopost_max_posts_per_day INTEGER NOT NULL DEFAULT 4,
      autopost_active_start TEXT NOT NULL DEFAULT '08:00',
      autopost_active_end TEXT NOT NULL DEFAULT '23:00',
      autopost_post_immediately INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);
}

export function createFollowEdgesTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS follow_edges (
      from_account TEXT NOT NULL,
      to_account TEXT NOT NULL,
      status TEXT NOT NULL,
      twitter_status INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      last_checked_at TEXT,
      last_follow_attempt_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (from_account, to_account)
    );

    CREATE INDEX IF NOT EXISTS idx_follow_edges_status ON follow_edges(status);
    CREATE INDEX IF NOT EXISTS idx_follow_edges_from_status ON follow_edges(from_account, status);
  `);
}

export function getFollowEdge(db, fromAccount, toAccount) {
  return db.prepare('SELECT * FROM follow_edges WHERE from_account = ? AND to_account = ?').get(fromAccount, toAccount);
}

export function listFollowEdges(db, status) {
  if (status) {
    return db.prepare('SELECT * FROM follow_edges WHERE status = ? ORDER BY updated_at DESC').all(status);
  }
  return db.prepare('SELECT * FROM follow_edges ORDER BY updated_at DESC').all();
}

export function countFollowAttemptsByAccount(db, fromAccount, sinceIso) {
  return db.prepare(`
    SELECT COUNT(*) AS count
    FROM follow_edges
    WHERE from_account = ?
      AND last_follow_attempt_at IS NOT NULL
      AND last_follow_attempt_at >= ?
  `).get(fromAccount, sinceIso).count;
}

export function upsertFollowEdge(db, edge) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO follow_edges (
      from_account, to_account, status, twitter_status, attempts, last_error,
      last_checked_at, last_follow_attempt_at, created_at, updated_at
    ) VALUES (
      @fromAccount, @toAccount, @status, @twitterStatus, 1, @lastError,
      @lastCheckedAt, @lastFollowAttemptAt, @now, @now
    )
    ON CONFLICT(from_account, to_account) DO UPDATE SET
      status = excluded.status,
      twitter_status = excluded.twitter_status,
      attempts = follow_edges.attempts + 1,
      last_error = excluded.last_error,
      last_checked_at = COALESCE(excluded.last_checked_at, follow_edges.last_checked_at),
      last_follow_attempt_at = COALESCE(excluded.last_follow_attempt_at, follow_edges.last_follow_attempt_at),
      updated_at = excluded.updated_at
  `).run({
    fromAccount: edge.fromAccount,
    toAccount: edge.toAccount,
    status: edge.status,
    twitterStatus: edge.twitterStatus ?? null,
    lastError: edge.lastError ?? null,
    lastCheckedAt: edge.lastCheckedAt ?? null,
    lastFollowAttemptAt: edge.lastFollowAttemptAt ?? null,
    now
  });
}

export function resetFollowEdges(db, fromAccounts = []) {
  if (!fromAccounts.length) {
    return db.prepare('DELETE FROM follow_edges').run().changes;
  }

  const placeholders = fromAccounts.map(() => '?').join(',');
  return db.prepare(`DELETE FROM follow_edges WHERE from_account IN (${placeholders})`).run(...fromAccounts).changes;
}

export function splitCsv(value) {
  if (!value) return [];
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

export function mapAccountRow(row) {
  return {
    id: row.id,
    enabled: Boolean(row.enabled),
    auth: {
      cookie: row.cookie,
      csrfToken: row.csrf_token,
      language: row.language
    },
    contentProfile: {
      persona: row.persona || `Personal account sharing short thoughts as @${row.id}.`,
      language: row.language,
      style: row.style,
      tone: row.tone,
      niches: splitCsv(row.niches),
      avoid: splitCsv(row.avoid)
    },
    autopost: {
      enabled: Boolean(row.autopost_enabled),
      minMinutes: row.autopost_min_minutes,
      maxMinutes: row.autopost_max_minutes,
      maxPostsPerDay: row.autopost_max_posts_per_day,
      activeHours: {
        start: row.autopost_active_start,
        end: row.autopost_active_end
      },
      postImmediatelyOnStart: Boolean(row.autopost_post_immediately)
    }
  };
}

export function insertAccount(db, account) {
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT OR IGNORE INTO accounts (
      id, enabled, cookie, csrf_token, language,
      persona, style, tone, niches, avoid,
      autopost_enabled, autopost_min_minutes, autopost_max_minutes,
      autopost_max_posts_per_day, autopost_active_start, autopost_active_end,
      autopost_post_immediately, created_at, updated_at
    ) VALUES (
      @id, @enabled, @cookie, @csrfToken, @language,
      @persona, @style, @tone, @niches, @avoid,
      @autopostEnabled, @autopostMinMinutes, @autopostMaxMinutes,
      @autopostMaxPostsPerDay, @autopostActiveStart, @autopostActiveEnd,
      @autopostPostImmediately, @createdAt, @updatedAt
    )
  `).run(toAccountRow(account, now));

  return result.changes > 0;
}

export function listAccounts(db) {
  return db.prepare('SELECT * FROM accounts ORDER BY id').all().map(mapAccountRow);
}

export function findAccountById(db, accountId) {
  const row = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
  return row ? mapAccountRow(row) : undefined;
}

export function setAccountEnabled(db, accountId, enabled) {
  const result = db.prepare('UPDATE accounts SET enabled = ?, updated_at = ? WHERE id = ?')
    .run(enabled ? 1 : 0, new Date().toISOString(), accountId);

  if (result.changes === 0) {
    throw new Error(`Unknown account: ${accountId}`);
  }
}

function toAccountRow(account, now) {
  return {
    id: account.id,
    enabled: account.enabled === false ? 0 : 1,
    cookie: account.auth.cookie,
    csrfToken: account.auth.csrfToken,
    language: account.auth.language || account.contentProfile?.language || 'en',
    persona: account.contentProfile?.persona || '',
    style: account.contentProfile?.style || 'soft motivation',
    tone: account.contentProfile?.tone || 'natural, warm, grounded',
    niches: Array.isArray(account.contentProfile?.niches) ? account.contentProfile.niches.join(', ') : account.contentProfile?.niches || '',
    avoid: Array.isArray(account.contentProfile?.avoid) ? account.contentProfile.avoid.join(', ') : account.contentProfile?.avoid || '',
    autopostEnabled: account.autopost?.enabled ? 1 : 0,
    autopostMinMinutes: account.autopost?.minMinutes ?? 180,
    autopostMaxMinutes: account.autopost?.maxMinutes ?? 600,
    autopostMaxPostsPerDay: account.autopost?.maxPostsPerDay ?? 4,
    autopostActiveStart: account.autopost?.activeHours?.start || '08:00',
    autopostActiveEnd: account.autopost?.activeHours?.end || '23:00',
    autopostPostImmediately: account.autopost?.postImmediatelyOnStart ? 1 : 0,
    createdAt: now,
    updatedAt: now
  };
}
