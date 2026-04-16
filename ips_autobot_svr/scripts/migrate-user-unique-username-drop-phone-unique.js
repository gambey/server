/**
 * Allow duplicated phone numbers and enforce unique usernames.
 * Run once: node scripts/migrate-user-unique-username-drop-phone-unique.js
 */
require('dotenv').config();
const mysql = require('mysql2/promise');

const config = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'gR7iKWTvQLLqhhwn',
  database: process.env.DB_NAME || 'ips_autobot',
};

async function getIndexNames(conn, table) {
  const [rows] = await conn.query('SHOW INDEX FROM ??', [table]);
  const names = new Set();
  for (const row of rows) {
    if (row && row.Key_name) names.add(row.Key_name);
  }
  return names;
}

async function ensureUsernameUnique(conn) {
  const [[dup]] = await conn.query(`
    SELECT username, COUNT(*) AS cnt
    FROM users
    WHERE username IS NOT NULL AND TRIM(username) <> ''
    GROUP BY username
    HAVING cnt > 1
    LIMIT 1
  `);
  if (dup) {
    throw new Error(`Duplicate username found (${dup.username}). Please resolve duplicates before migration.`);
  }

  const indexes = await getIndexNames(conn, 'users');
  if (!indexes.has('uq_users_username')) {
    await conn.query('ALTER TABLE users ADD UNIQUE INDEX uq_users_username (username)');
    console.log('UNIQUE INDEX uq_users_username created.');
  } else {
    console.log('UNIQUE INDEX uq_users_username already exists. Skip.');
  }
}

async function dropPhoneUnique(conn) {
  const indexes = await getIndexNames(conn, 'users');
  if (indexes.has('phone')) {
    await conn.query('ALTER TABLE users DROP INDEX phone');
    console.log('Unique index `phone` dropped.');
  } else {
    console.log('Unique index `phone` not found. Skip.');
  }
}

async function migrate() {
  const conn = await mysql.createConnection(config);
  try {
    await ensureUsernameUnique(conn);
    await dropPhoneUnique(conn);
    console.log('Migration done: users.username unique + users.phone non-unique.');
  } finally {
    await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err && (err.stack || err.message || err));
  process.exit(1);
});
