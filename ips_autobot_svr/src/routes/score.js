const express = require('express');
const { authMiddleware, requireAdmin, requireUserOrAdmin } = require('../middleware/auth');
const scoreController = require('../controllers/scoreController');

const router = express.Router();

/**
 * @openapi
 * /api/score/change:
 *   post:
 *     summary: Increase or deduct user score (admin only)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [change_type, tier_days, app]
 *             properties:
 *               app: { type: string, enum: [zhiling, yifei], description: Client app for score columns and score_record }
 *               user_id: { type: integer, description: Target user id (or use phone) }
 *               phone: { type: string, description: Target user phone (or use user_id) }
 *               tier_days: { type: integer, enum: [30, 90, 180, 365], description: "Score tier days" }
 *               score_change: { type: integer, minimum: 1, description: Optional override amount; defaults to selected tier score from users table for this app }
 *               change_type: { type: integer, enum: [0, 1], description: "0=add, 1=deduct" }
 *     responses:
 *       201:
 *         description: Score changed and record created
 *       400:
 *         description: Bad request or insufficient score
 *       404:
 *         description: User not found
 */
router.post('/change', authMiddleware, requireAdmin, scoreController.changeScore);

/**
 * @openapi
 * /api/score/zhiling/batch/add:
 *   post:
 *     summary: Batch add zhiling score for users (admin only)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_ids, tier_days]
 *             properties:
 *               user_ids:
 *                 type: array
 *                 items: { type: integer }
 *               tier_days: { type: integer, enum: [30, 90, 180, 365] }
 *               score_change: { type: integer, minimum: 1, description: Optional override amount; default uses selected tier score }
 *     responses:
 *       201:
 *         description: Batch add completed
 *       400:
 *         description: Bad request / strategy mismatch / insufficient score
 */
router.post('/zhiling/batch/add', authMiddleware, requireAdmin, (req, _res, next) => {
  req.body = { ...req.body, app: 'zhiling', change_type: 0 };
  next();
}, scoreController.batchChangeScore);

/**
 * @openapi
 * /api/score/zhiling/batch/add-expire:
 *   post:
 *     summary: Batch add zhiling expire days and deduct score (admin only)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_ids, tier_days]
 *             properties:
 *               user_ids:
 *                 type: array
 *                 items: { type: integer }
 *               tier_days: { type: integer, enum: [30, 90, 180, 365], description: Expire days to add and tier score basis }
 *               score_change: { type: integer, minimum: 1, description: Optional override deducted score; default uses selected tier score }
 *     responses:
 *       201:
 *         description: Batch add expire completed and score deducted
 *       400:
 *         description: Bad request / strategy mismatch / insufficient score
 */
router.post('/zhiling/batch/add-expire', authMiddleware, requireAdmin, (req, _res, next) => {
  req.body = { ...req.body, app: 'zhiling' };
  next();
}, scoreController.batchAddExpireAndDeductScore);

/**
 * @openapi
 * /api/score/yifei/batch/add:
 *   post:
 *     summary: Batch add yifei score for users (admin only)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_ids, tier_days]
 *             properties:
 *               user_ids:
 *                 type: array
 *                 items: { type: integer }
 *               tier_days: { type: integer, enum: [30, 90, 180, 365] }
 *               score_change: { type: integer, minimum: 1, description: Optional override amount; default uses selected tier score }
 *     responses:
 *       201:
 *         description: Batch add completed
 *       400:
 *         description: Bad request / strategy mismatch / insufficient score
 */
router.post('/yifei/batch/add', authMiddleware, requireAdmin, (req, _res, next) => {
  req.body = { ...req.body, app: 'yifei', change_type: 0 };
  next();
}, scoreController.batchChangeScore);

/**
 * @openapi
 * /api/score/zhiling/batch/reduce-expire:
 *   post:
 *     summary: Batch reduce zhiling expire days (admin only)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_ids, reduce_days]
 *             properties:
 *               user_ids:
 *                 type: array
 *                 items: { type: integer }
 *               reduce_days: { type: integer, minimum: 1 }
 *     responses:
 *       201:
 *         description: Batch reduce expire completed
 *       400:
 *         description: Bad request
 */
router.post('/zhiling/batch/reduce-expire', authMiddleware, requireAdmin, (req, _res, next) => {
  req.body = { ...req.body, app: 'zhiling' };
  next();
}, scoreController.batchReduceExpire);

/**
 * @openapi
 * /api/score/yifei/batch/add-expire:
 *   post:
 *     summary: Batch add yifei expire days and deduct score (admin only)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_ids, tier_days]
 *             properties:
 *               user_ids:
 *                 type: array
 *                 items: { type: integer }
 *               tier_days: { type: integer, enum: [30, 90, 180, 365], description: Expire days to add and tier score basis }
 *               score_change: { type: integer, minimum: 1, description: Optional override deducted score; default uses selected tier score }
 *     responses:
 *       201:
 *         description: Batch add expire completed and score deducted
 *       400:
 *         description: Bad request / strategy mismatch / insufficient score
 */
router.post('/yifei/batch/add-expire', authMiddleware, requireAdmin, (req, _res, next) => {
  req.body = { ...req.body, app: 'yifei' };
  next();
}, scoreController.batchAddExpireAndDeductScore);

/**
 * @openapi
 * /api/score/yifei/batch/reduce-expire:
 *   post:
 *     summary: Batch reduce yifei expire days (admin only)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [user_ids, reduce_days]
 *             properties:
 *               user_ids:
 *                 type: array
 *                 items: { type: integer }
 *               reduce_days: { type: integer, minimum: 1 }
 *     responses:
 *       201:
 *         description: Batch reduce expire completed
 *       400:
 *         description: Bad request
 */
router.post('/yifei/batch/reduce-expire', authMiddleware, requireAdmin, (req, _res, next) => {
  req.body = { ...req.body, app: 'yifei' };
  next();
}, scoreController.batchReduceExpire);

/**
 * @openapi
 * /api/score/records:
 *   get:
 *     summary: List score records (admin sees all, user sees own)
 *     tags: [Score]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: app
 *         required: true
 *         schema: { type: string, enum: [zhiling, yifei] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 20 }
 *       - in: query
 *         name: user_id
 *         schema: { type: integer }
 *       - in: query
 *         name: username
 *         schema: { type: string }
 *       - in: query
 *         name: phone
 *         schema: { type: string }
 *       - in: query
 *         name: change_type
 *         schema: { type: integer, enum: [0, 1] }
 *       - in: query
 *         name: start_date
 *         schema: { type: string, format: date-time }
 *       - in: query
 *         name: end_date
 *         schema: { type: string, format: date-time }
 *     responses:
 *       200:
 *         description: Paginated score records
 */
router.get('/records', authMiddleware, requireUserOrAdmin, scoreController.listScoreRecords);

module.exports = router;
