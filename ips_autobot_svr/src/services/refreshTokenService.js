const crypto = require('crypto');
const pool = require('../config/db');
const config = require('../config');
const { isValidApp } = require('../utils/clientApp');

function hashToken(plain) {
  return crypto.createHash('sha256').update(String(plain), 'utf8').digest('hex');
}

function generateRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

function refreshExpiresDays() {
  const d = parseInt(config.jwt.refreshExpiresDays, 10);
  return Number.isInteger(d) && d > 0 ? d : 30;
}

/**
 * Create a refresh token row; returns plaintext token (only shown once).
 * @param {{ userId: number, app: string, macAddr?: string|null }} opts
 */
async function issue({ userId, app, macAddr = null }) {
  if (!isValidApp(app)) {
    const err = new Error('app must be zhiling or yifei');
    err.statusCode = 400;
    throw err;
  }
  const plain = generateRefreshToken();
  const tokenHash = hashToken(plain);
  const days = refreshExpiresDays();
  await pool.query(
    `INSERT INTO user_refresh_tokens (user_id, token_hash, app, mac_addr, expires_at)
     VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
    [userId, tokenHash, app, macAddr || null, days]
  );
  return plain;
}

/**
 * Validate refresh token, rotate it, return { userId, app, accessPayloadHint, refreshToken }.
 * Enforces MAC match when the stored token has mac_addr set.
 * @param {{ refreshToken: string, app: string, macAddr?: string|null }} opts
 */
async function rotate({ refreshToken, app, macAddr = null }) {
  if (!refreshToken || typeof refreshToken !== 'string') {
    const err = new Error('refreshToken required');
    err.statusCode = 400;
    throw err;
  }
  if (!isValidApp(app)) {
    const err = new Error('app must be zhiling or yifei');
    err.statusCode = 400;
    throw err;
  }

  const tokenHash = hashToken(refreshToken);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT id, user_id, app, mac_addr, expires_at, revoked
       FROM user_refresh_tokens
       WHERE token_hash = ?
       FOR UPDATE`,
      [tokenHash]
    );
    const row = rows[0];
    if (!row) {
      const err = new Error('Invalid refresh token');
      err.statusCode = 401;
      throw err;
    }
    if (Number(row.revoked) === 1) {
      const err = new Error('Refresh token revoked');
      err.statusCode = 401;
      throw err;
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      const err = new Error('Refresh token expired');
      err.statusCode = 401;
      throw err;
    }
    if (row.app !== app) {
      const err = new Error('Refresh token app mismatch');
      err.statusCode = 401;
      throw err;
    }

    if (row.mac_addr) {
      if (!macAddr || String(macAddr).trim() === '') {
        const err = new Error('mac_addr required for this refresh token');
        err.statusCode = 401;
        throw err;
      }
      if (String(macAddr).toUpperCase() !== String(row.mac_addr).toUpperCase()) {
        const err = new Error('MAC does not match refresh token binding');
        err.statusCode = 401;
        throw err;
      }
    }

    const [users] = await conn.query(
      'SELECT id, phone, status FROM users WHERE id = ? LIMIT 1',
      [row.user_id]
    );
    const user = users[0];
    if (!user || Number(user.status) !== 1) {
      await conn.query('UPDATE user_refresh_tokens SET revoked = 1 WHERE id = ?', [row.id]);
      await conn.commit();
      const err = new Error(user ? 'User disabled' : 'User not found');
      err.statusCode = user ? 403 : 401;
      throw err;
    }

    await conn.query(
      'UPDATE user_refresh_tokens SET revoked = 1, last_used_at = NOW() WHERE id = ?',
      [row.id]
    );

    const newPlain = generateRefreshToken();
    const newHash = hashToken(newPlain);
    const days = refreshExpiresDays();
    const boundMac = row.mac_addr || macAddr || null;
    await conn.query(
      `INSERT INTO user_refresh_tokens (user_id, token_hash, app, mac_addr, expires_at)
       VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
      [row.user_id, newHash, app, boundMac, days]
    );

    await conn.commit();
    return {
      userId: user.id,
      phone: user.phone,
      app,
      refreshToken: newPlain,
    };
  } catch (e) {
    try {
      await conn.rollback();
    } catch { /* ignore */ }
    throw e;
  } finally {
    conn.release();
  }
}

/** Revoke a single refresh token by plaintext. */
async function revokeByToken(refreshToken) {
  if (!refreshToken) return false;
  const tokenHash = hashToken(refreshToken);
  const [result] = await pool.query(
    'UPDATE user_refresh_tokens SET revoked = 1 WHERE token_hash = ? AND revoked = 0',
    [tokenHash]
  );
  return result.affectedRows > 0;
}

/** Revoke all refresh tokens for a user (optionally scoped by app). */
async function revokeAllForUser(userId, app = null) {
  if (app && isValidApp(app)) {
    await pool.query(
      'UPDATE user_refresh_tokens SET revoked = 1 WHERE user_id = ? AND app = ? AND revoked = 0',
      [userId, app]
    );
    return;
  }
  await pool.query(
    'UPDATE user_refresh_tokens SET revoked = 1 WHERE user_id = ? AND revoked = 0',
    [userId]
  );
}

/**
 * Sync mac_addr on active refresh rows when user MAC binding changes (putMac).
 * @param {number} userId
 * @param {string} app
 * @param {string} macAddr normalized MAC
 */
async function updateMacForUserApp(userId, app, macAddr) {
  if (!isValidApp(app)) {
    const err = new Error('app must be zhiling or yifei');
    err.statusCode = 400;
    throw err;
  }
  await pool.query(
    `UPDATE user_refresh_tokens
     SET mac_addr = ?
     WHERE user_id = ? AND app = ? AND revoked = 0 AND expires_at > NOW()`,
    [macAddr || null, userId, app]
  );
}

module.exports = {
  issue,
  rotate,
  revokeByToken,
  revokeAllForUser,
  updateMacForUserApp,
  hashToken,
};
