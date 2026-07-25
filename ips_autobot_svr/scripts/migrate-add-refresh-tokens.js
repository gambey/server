/**
 * Add user_refresh_tokens table for access/refresh token auth.
 * Run: npm run db:migrate-refresh-tokens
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

async function migrate() {
  const conn = await mysql.createConnection(config);
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS user_refresh_tokens (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        token_hash CHAR(64) NOT NULL COMMENT 'sha256 hex of refresh token',
        app VARCHAR(16) NOT NULL COMMENT 'zhiling|yifei',
        mac_addr VARCHAR(32) DEFAULT NULL COMMENT 'bound device MAC AA:BB:...',
        expires_at DATETIME NOT NULL,
        revoked TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0=active 1=revoked',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_used_at DATETIME DEFAULT NULL,
        UNIQUE KEY uq_refresh_token_hash (token_hash),
        INDEX idx_refresh_user_app (user_id, app),
        INDEX idx_refresh_expires (expires_at),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('Table user_refresh_tokens ready.');
  } finally {
    await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err && (err.stack || err.message || err));
  process.exit(1);
});
