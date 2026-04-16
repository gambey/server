/**
 * Add remark column to users table.
 * Run once: node scripts/migrate-add-user-remark.js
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
      ADD COLUMN remark VARCHAR(256) NOT NULL DEFAULT '' COMMENT '备注'
      AFTER username
    `);
    console.log('Column users.remark added.');
  } catch (err) {
    if (err.code === 'ER_DUP_FIELDNAME') {
      console.log('Column users.remark already exists. Skip.');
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
