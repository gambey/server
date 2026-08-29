const express = require('express');
const path = require('path');
const fs = require('fs');
const { authMiddleware, requireUser } = require('../middleware/auth');
const { isValidApp } = require('../utils/clientApp');

const router = express.Router();

/** App root = directory containing package.json (this file is src/routes/downloads.js). */
const APP_ROOT = path.resolve(__dirname, '..', '..');
const CLIENT_SETTINGS_ZIP = path.join(APP_ROOT, 'client_settings.zip');
const CLIENT_SETTINGS_YIFEI_ZIP = path.join(APP_ROOT, 'client_settings_yifei.zip');
const RELEASES_ROOT = path.join(APP_ROOT, 'releases');

function registerZipDownload(routePath, filePath, downloadName) {
  router.get(routePath, authMiddleware, requireUser, (req, res, next) => {
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: `${downloadName} not found` });
    }
    res.download(filePath, downloadName, (err) => {
      if (err) next(err);
    });
  });
}

function resolveReleasePaths(app) {
  const dir = path.join(RELEASES_ROOT, app);
  const versionJson = path.join(dir, 'version.json');
  const defaultExe = path.join(dir, 'app.exe');
  let exePath = defaultExe;
  if (!fs.existsSync(defaultExe) && fs.existsSync(versionJson)) {
    try {
      const meta = JSON.parse(fs.readFileSync(versionJson, 'utf8'));
      const fileName =
        meta && meta.fileName && String(meta.fileName).trim()
          ? path.basename(String(meta.fileName).trim())
          : '';
      if (fileName) {
        const altExe = path.join(dir, fileName);
        if (fs.existsSync(altExe)) exePath = altExe;
      }
    } catch {
      // keep defaultExe; readVersionMeta will surface invalid JSON
    }
  }
  return { dir, versionJson, exePath };
}

function readVersionMeta(app) {
  const { versionJson, exePath } = resolveReleasePaths(app);
  if (!fs.existsSync(versionJson)) {
    const err = new Error(`version.json not found for app ${app}`);
    err.statusCode = 404;
    throw err;
  }
  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(versionJson, 'utf8'));
  } catch {
    const err = new Error(`Invalid version.json for app ${app}`);
    err.statusCode = 500;
    throw err;
  }
  const version = meta && typeof meta.version === 'string' ? meta.version.trim() : '';
  if (!version) {
    const err = new Error(`version.json missing version for app ${app}`);
    err.statusCode = 500;
    throw err;
  }
  const fileName =
    meta.fileName && String(meta.fileName).trim()
      ? String(meta.fileName).trim()
      : `${app}.exe`;
  const sha256 = meta.sha256 != null ? String(meta.sha256).trim().toLowerCase() : '';
  const notes = meta.notes != null ? String(meta.notes) : '';
  let size = null;
  if (fs.existsSync(exePath)) {
    size = fs.statSync(exePath).size;
  }
  return { app, version, fileName, sha256, notes, size };
}

/**
 * @openapi
 * /api/client-settings.zip:
 *   get:
 *     summary: Download bundled client settings archive
 *     description: >-
 *       Returns client_settings.zip from the application root (same folder as package.json), not process.cwd().
 *       Requires user JWT in Authorization Bearer header; admin tokens are rejected.
 *     tags: [Downloads]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: ZIP file
 *         content:
 *           application/zip:
 *             schema:
 *               type: string
 *               format: binary
 *       404:
 *         description: File not present on server
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       401:
 *         description: Missing, invalid, or expired token
 *       403:
 *         description: User role required (admin JWT not allowed)
 */
registerZipDownload('/client-settings.zip', CLIENT_SETTINGS_ZIP, 'client_settings.zip');

/**
 * @openapi
 * /api/client-settings-yifei.zip:
 *   get:
 *     summary: Download yifei client settings archive
 *     description: >-
 *       Returns client_settings_yifei.zip from the application root (same folder as package.json).
 *       Requires user JWT in Authorization Bearer header; admin tokens are rejected.
 *     tags: [Downloads]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: ZIP file
 *         content:
 *           application/zip:
 *             schema:
 *               type: string
 *               format: binary
 *       404:
 *         description: File not present on server
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       401:
 *         description: Missing, invalid, or expired token
 *       403:
 *         description: User role required (admin JWT not allowed)
 */
registerZipDownload('/client-settings-yifei.zip', CLIENT_SETTINGS_YIFEI_ZIP, 'client_settings_yifei.zip');

/**
 * @openapi
 * /api/client-releases/{app}/latest:
 *   get:
 *     summary: Get latest client EXE release metadata
 *     description: >-
 *       Reads releases/{app}/version.json from the application root.
 *       app must be zhiling or yifei. Requires user JWT.
 *     tags: [Downloads]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: app
 *         required: true
 *         schema: { type: string, enum: [zhiling, yifei] }
 *     responses:
 *       200:
 *         description: Latest release metadata
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 code: { type: integer, example: 0 }
 *                 data:
 *                   type: object
 *                   properties:
 *                     app: { type: string }
 *                     version: { type: string, example: "1.0.8" }
 *                     fileName: { type: string }
 *                     sha256: { type: string }
 *                     notes: { type: string }
 *                     size: { type: integer, nullable: true }
 *       400:
 *         description: Invalid app
 *       404:
 *         description: version.json not found
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: User role required
 */
router.get('/client-releases/:app/latest', authMiddleware, requireUser, (req, res) => {
  const app = String(req.params.app || '').trim().toLowerCase();
  if (!isValidApp(app)) {
    return res.status(400).json({ code: 400, message: 'app must be zhiling or yifei' });
  }
  try {
    const data = readVersionMeta(app);
    return res.json({ code: 0, data });
  } catch (e) {
    const status = e.statusCode || 500;
    return res.status(status).json({ code: status, message: e.message || 'Failed to read release metadata' });
  }
});

/**
 * @openapi
 * /api/client-releases/{app}/download:
 *   get:
 *     summary: Download latest client single-file EXE
 *     description: >-
 *       Streams releases/{app}/app.exe. Download filename comes from version.json fileName.
 *       Requires user JWT.
 *     tags: [Downloads]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: app
 *         required: true
 *         schema: { type: string, enum: [zhiling, yifei] }
 *     responses:
 *       200:
 *         description: EXE binary
 *         content:
 *           application/octet-stream:
 *             schema:
 *               type: string
 *               format: binary
 *       400:
 *         description: Invalid app
 *       404:
 *         description: EXE or version metadata missing
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: User role required
 */
router.get('/client-releases/:app/download', authMiddleware, requireUser, (req, res, next) => {
  const app = String(req.params.app || '').trim().toLowerCase();
  if (!isValidApp(app)) {
    return res.status(400).json({ code: 400, message: 'app must be zhiling or yifei' });
  }
  const { exePath } = resolveReleasePaths(app);
  if (!fs.existsSync(exePath)) {
    return res.status(404).json({ code: 404, message: `app.exe not found for app ${app}` });
  }
  let downloadName = `${app}.exe`;
  try {
    downloadName = readVersionMeta(app).fileName || downloadName;
  } catch {
    // EXE exists; use default name if version.json is broken
  }
  res.download(exePath, downloadName, (err) => {
    if (err) next(err);
  });
});

module.exports = router;
