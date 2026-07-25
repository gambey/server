/**
 * Add is_test column to users table.
 * Run once: npm run db:migrate-user-is-test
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
      ALTER TABLE users
      ADD COLUMN is_test TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0=否 1=是'
      AFTER mac_addr_yifei
    `);
    console.log('Column users.is_test added.');
  } catch (err) {
    if (err.code === 'ER_DUP_FIELDNAME') {
      console.log('Column users.is_test already exists. Skip.');
    } else {
      throw err;
    }
  } finally {
    await conn.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err && (err.stack || err.message || err));
  process.exit(1);
});
