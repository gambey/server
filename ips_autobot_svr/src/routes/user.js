const express = require('express');
const { decryptPasswordFields } = require('../middleware/decryptPassword');
const { authMiddleware, requireAdmin, requireUserOrAdmin, requireUser, requireSuperAdmin } = require('../middleware/auth');
const userController = require('../controllers/userController');

const router = express.Router();

/**
 * @openapi
 * /api/users:
 *   get:
 *     summary: List users (admin only; ordered by id ASC)
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: username
 *         schema: { type: string }
 *       - in: query
 *         name: remark
 *         schema: { type: string }
 *       - in: query
 *         name: phone
 *         schema: { type: string }
 *       - in: query
 *         name: status
 *         schema: { type: integer, enum: [0, 1] }
 *       - in: query
 *         name: is_test
 *         schema: { type: integer, enum: [0, 1], description: "0=否 1=是，筛选测试/非测试用户" }
 *       - in: query
 *         name: created_at_from
 *         schema: { type: string }
 *       - in: query
 *         name: created_at_to
 *         schema: { type: string }
 *       - in: query
 *         name: last_login_from
 *         schema: { type: string }
 *       - in: query
 *         name: last_login_to
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: User list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code: { type: integer, example: 0 }
 *                 data:
 *                   type: object
 *                   properties:
 *                     items:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           id: { type: integer }
 *                           username: { type: string, nullable: true }
 *                           remark: { type: string }
 *                           phone: { type: string }
 *                           is_test: { type: integer, enum: [0, 1], description: "0=否 1=是" }
 *                           status: { type: integer }
 *                           created_at: { type: string }
 *                           last_login_at: { type: string, nullable: true }
 *                           clients:
 *                             type: object
 *                             description: Per-app zhiling and yifei slices (MAC, score, tiers, member_type, member_expire_at)
 *                             properties:
 *                               zhiling: { type: object }
 *                               yifei: { type: object }
 *   post:
 *     summary: Create user
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [username, phone, passwordEncrypted]
 *             properties:
 *               username: { type: string, description: User display name }
 *               phone: { type: string }
 *               passwordEncrypted: { type: string }
 *               member_type: { type: integer, enum: [0, 1], description: "Initial member_type for zhiling client only; yifei starts as 0" }
 *               isTest: { type: integer, enum: [0, 1], description: "Whether this is a test user; when 1, both apps get 15 days membership on create" }
 *     responses:
 *       201:
 *         description: User created; response includes is_test and clients.zhiling/yifei (test users include 15-day member_expire_at)
 *       409:
 *         description: Username already registered
 */
router.get('/', authMiddleware, requireAdmin, userController.listUsers);
router.post('/', decryptPasswordFields, userController.createUser);
/**
 * @openapi
 * /api/users/batch:
 *   post:
 *     summary: Batch create users
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [users]
 *             properties:
 *               users:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 500
 *                 items:
 *                   type: object
 *                   required: [username, phone, passwordEncrypted]
 *                   properties:
 *                     username: { type: string }
 *                     phone: { type: string }
 *                     passwordEncrypted: { type: string }
 *                     member_type: { type: integer, enum: [0, 1] }
 *                     isTest: { type: integer, enum: [0, 1] }
 *     responses:
 *       201:
 *         description: Created at least one user; per-item result returned
 *       400:
 *         description: Request invalid or all items failed
 */
router.post('/batch', userController.batchCreateUsers);

/**
 * @openapi
 * /api/users/login:
 *   post:
 *     summary: User login (by phone or username)
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [passwordEncrypted]
 *             properties:
 *               phone: { type: string, description: Phone number (use either phone or username) }
 *               username: { type: string, description: Username (use either phone or username) }
 *               passwordEncrypted: { type: string }
 *               app: { type: string, enum: [zhiling, yifei], description: "When set, issues refreshToken bound to this app" }
 *               mac_addr: { type: string, description: "Optional device MAC; bound to refreshToken when provided" }
 *     responses:
 *       200:
 *         description: Login success; user object has shared fields and clients.zhiling / clients.yifei
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code: { type: integer, example: 0 }
 *                 data:
 *                   type: object
 *                   properties:
 *                     token: { type: string, description: Access JWT (default 12h) }
 *                     refreshToken: { type: string, nullable: true, description: Opaque refresh token (only when app is provided) }
 *                     user:
 *                       type: object
 *                       properties:
 *                         id: { type: integer }
 *                         username: { type: string, nullable: true }
 *                         remark: { type: string }
 *                         phone: { type: string }
 *                         status: { type: integer }
 *                         created_at: { type: string }
 *                         clients: { type: object }
 *                         last_login_at: { type: string, format: date-time }
 *       400:
 *         description: Phone or username and password required
 *       401:
 *         description: Invalid credentials
 *       409:
 *         description: Multiple accounts share the same phone; use username login
 */
router.post('/login', decryptPasswordFields, userController.login);

/**
 * @openapi
 * /api/users/token/refresh:
 *   post:
 *     summary: Refresh access token (rotating refresh token; MAC-bound when issued with mac_addr)
 *     tags: [User]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [refreshToken, app]
 *             properties:
 *               refreshToken: { type: string }
 *               app: { type: string, enum: [zhiling, yifei] }
 *               mac_addr: { type: string, description: "Required when the refresh token was bound to a MAC" }
 *     responses:
 *       200:
 *         description: New access token and rotated refreshToken
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code: { type: integer, example: 0 }
 *                 data:
 *                   type: object
 *                   properties:
 *                     token: { type: string }
 *                     refreshToken: { type: string }
 *       400:
 *         description: Missing app or invalid MAC
 *       401:
 *         description: Invalid, expired, revoked, or MAC mismatch
 *       403:
 *         description: User disabled
 */
router.post('/token/refresh', userController.refreshAccessToken);

/**
 * @openapi
 * /api/users/logout:
 *   post:
 *     summary: Logout and revoke refresh token(s)
 *     tags: [User]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               refreshToken: { type: string, description: "Preferred: revoke this refresh token (works even if access JWT expired)" }
 *     responses:
 *       200:
 *         description: Logged out
 */
router.post('/logout', userController.logout);
/**
 * @openapi
 * /api/users/me:
 *   get:
 *     summary: Get current user profile
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Current user profile
 *       401:
 *         description: Unauthorized
 */
router.get('/me', authMiddleware, requireUser, userController.me);

/**
 * @openapi
 * /api/users/password:
 *   put:
 *     summary: Change password (no old password required; user self or admin for another user)
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [newPasswordEncrypted]
 *             properties:
 *               newPasswordEncrypted: { type: string }
 *               userId: { type: integer, description: "Admin only: target user id" }
 *     responses:
 *       200:
 *         description: Password updated
 */
router.put('/password', authMiddleware, requireUserOrAdmin, decryptPasswordFields, userController.changePassword);

/**
 * @openapi
 * /api/users/mac:
 *   get:
 *     summary: Get bound MAC for current user or admin-specified user
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: app
 *         required: true
 *         schema: { type: string, enum: [zhiling, yifei] }
 *       - in: query
 *         name: userId
 *         schema: { type: integer }
 *         description: Required when caller is admin
 *     responses:
 *       200:
 *         description: Current mac_addr for app or null
 *       400:
 *         description: Missing userId for admin
 *   put:
 *     summary: Bind or update MAC (globally unique)
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [mac_addr, app]
 *             properties:
 *               app: { type: string, enum: [zhiling, yifei] }
 *               mac_addr: { type: string }
 *               userId: { type: integer, description: Admin only — target user id }
 *     responses:
 *       200:
 *         description: MAC bound for app
 *       400:
 *         description: Invalid MAC or missing userId for admin
 *       409:
 *         description: MAC already used by another user
 */
router.get('/mac', authMiddleware, requireUserOrAdmin, userController.getMac);
router.put('/mac', authMiddleware, requireUserOrAdmin, userController.putMac);

/**
 * @openapi
 * /api/users/mac/verify:
 *   post:
 *     summary: Verify MAC matches bound value (user JWT only)
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [mac_addr, app]
 *             properties:
 *               app: { type: string, enum: [zhiling, yifei] }
 *               mac_addr: { type: string }
 *     responses:
 *       200:
 *         description: matched true/false per app; unbound returns matched false
 */
router.post('/mac/verify', authMiddleware, requireUser, userController.verifyMac);

/**
 * @openapi
 * /api/users/{id}/mac:
 *   delete:
 *     summary: Unbind user MAC (super admin only)
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *         description: Target user id
 *       - in: query
 *         name: app
 *         required: true
 *         schema: { type: string, enum: [zhiling, yifei] }
 *     responses:
 *       200:
 *         description: MAC cleared for app
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code: { type: integer, example: 0 }
 *                 data:
 *                   type: object
 *                   properties:
 *                     id: { type: integer }
 *                     mac_addr: { type: string, nullable: true, example: null }
 *       403:
 *         description: Super admin required
 *       404:
 *         description: User not found
 */
router.delete('/:id/mac', authMiddleware, requireSuperAdmin, userController.unbindMac);

/**
 * @openapi
 * /api/users/{id}:
 *   put:
 *     summary: Update user profile fields (admin only; both super admin and normal admin can edit remark)
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: integer }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               username: { type: string, nullable: true }
 *               remark: { type: string, maxLength: 256, description: "User remark; editable by both super admin and normal admin" }
 *               phone: { type: string }
 *               status: { type: integer, enum: [0, 1] }
 *               clients:
 *                 type: object
 *                 properties:
 *                   zhiling:
 *                     type: object
 *                     description: Super-admin fields for zhiling; member_expire_at editable by admin
 *                     properties:
 *                       member_type: { type: integer, enum: [0, 1] }
 *                       member_expire_at: { type: string, format: date-time, nullable: true }
 *                       member_expire_days: { type: integer, minimum: 1 }
 *                       member_reduce_days: { type: integer, minimum: 1 }
 *                       score: { type: integer, minimum: 0 }
 *                       30d_score: { type: integer, minimum: 0 }
 *                       90d_score: { type: integer, minimum: 0 }
 *                       180d_score: { type: integer, minimum: 0 }
 *                       365d_score: { type: integer, minimum: 0 }
 *                       mac_addr: { type: string, nullable: true }
 *                   yifei:
 *                     type: object
 *                     properties:
 *                       member_type: { type: integer, enum: [0, 1] }
 *                       member_expire_at: { type: string, format: date-time, nullable: true }
 *                       member_expire_days: { type: integer, minimum: 1 }
 *                       member_reduce_days: { type: integer, minimum: 1 }
 *                       score: { type: integer, minimum: 0 }
 *                       30d_score: { type: integer, minimum: 0 }
 *                       90d_score: { type: integer, minimum: 0 }
 *                       180d_score: { type: integer, minimum: 0 }
 *                       365d_score: { type: integer, minimum: 0 }
 *                       mac_addr: { type: string, nullable: true }
 *     responses:
 *       200:
 *         description: User updated; data includes clients
 *       403:
 *         description: Admin required
 */
router.put('/:id', authMiddleware, requireAdmin, userController.updateUser);

/**
 * @openapi
 * /api/users/{id}/disable:
 *   put:
 *     summary: Disable user (admin only)
 *     tags: [User]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: User disabled
 *       404:
 *         description: User not found
 */
router.put('/:id/disable', authMiddleware, requireAdmin, userController.disableUser);
router.put('/:id/enable', authMiddleware, requireAdmin, userController.enableUser);

module.exports = router;
