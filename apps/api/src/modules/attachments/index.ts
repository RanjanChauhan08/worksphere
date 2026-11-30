import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import { env } from '../../config/env.js';
import { pool, type Db } from '../../db/pool.js';
import { withTransaction } from '../../db/tx.js';
import { recordActivity } from '../../lib/activity.js';
import { recordAudit } from '../../lib/audit.js';
import { orgContext } from '../../lib/context.js';
import { sha256 } from '../../lib/crypto.js';
import { AppError, notFound } from '../../lib/errors.js';
import { sendData } from '../../lib/http.js';
import { uuid, withOrg } from '../../lib/schemas.js';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } });
const taskParams = withOrg({ taskId: uuid });
const attachmentParams = withOrg({ attachmentId: uuid });
const COLS = `a.id, a.task_id AS "taskId", a.file_name AS "fileName", a.content_type AS "contentType", a.size_bytes AS "sizeBytes",
  a.sha256, a.uploaded_by AS "uploadedBy", u.name AS "uploadedByName", a.created_at AS "createdAt"`;

/** Strips path parts and control characters so a file name cannot escape or break headers. */
export function safeFileName(name: string): string {
  // Control characters (U+0000 to U+001F), quotes and slashes become underscores.
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  const UNSAFE = /[\u0000-\u001f"\\/]/g;
  const base = path.basename(name).replace(UNSAFE, '_').trim();
  return (base || 'file').slice(0, 255);
}

async function taskInfo(db: Db, orgId: string, taskId: string) {
  const { rows } = await db.query<{ project_id: string; title: string }>(
    'SELECT project_id, title FROM tasks WHERE org_id = $1 AND id = $2',
    [orgId, taskId],
  );
  return rows[0] ?? null;
}

export const attachmentRoutes = Router({ mergeParams: true });

attachmentRoutes.get('/tasks/:taskId/attachments', validate({ params: taskParams }), requireOrg(), async (req: Request, res: Response) => {
  const { taskId } = req.valid.params as { taskId: string };
  if (!(await taskInfo(pool, req.org!.id, taskId))) throw notFound('Task');
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM attachments a JOIN users u ON u.id = a.uploaded_by WHERE a.org_id = $1 AND a.task_id = $2 ORDER BY a.created_at`,
    [req.org!.id, taskId],
  );
  sendData(res, rows);
});

attachmentRoutes.post(
  '/tasks/:taskId/attachments',
  validate({ params: taskParams }),
  requireOrg('comments:write'),
  upload.single('file'),
  async (req: Request, res: Response) => {
    const ctx = orgContext(req);
    const { taskId } = req.valid.params as { taskId: string };
    const file = req.file;
    if (!file) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a file to upload.', { fields: { file: ['A file is required.'] } });
    if (!ALLOWED_TYPES.has(file.mimetype)) throw new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'This file type is not allowed.');

    // Stored under a random key, never under the user's file name.
    const storageKey = `${ctx.orgId}/${randomUUID()}`;
    const fullPath = path.resolve(env.ATTACHMENTS_DIR, storageKey);
    await mkdir(path.dirname(fullPath), { recursive: true });
    await writeFile(fullPath, file.buffer);
    try {
      const attachment = await withTransaction(async (db) => {
        const task = await taskInfo(db, ctx.orgId, taskId);
        if (!task) throw notFound('Task');
        const { rows } = await db.query<{ id: string }>(
          `INSERT INTO attachments (org_id, task_id, uploaded_by, file_name, content_type, size_bytes, sha256, storage_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [ctx.orgId, taskId, ctx.actorId, safeFileName(file.originalname), file.mimetype, file.size, sha256(file.buffer), storageKey],
        );
        const id = rows[0]!.id;
        await recordActivity(db, {
          orgId: ctx.orgId,
          projectId: task.project_id,
          taskId,
          actorId: ctx.actorId,
          type: 'attachment.added',
          payload: { attachmentId: id, fileName: safeFileName(file.originalname), title: task.title },
        });
        await recordAudit(db, ctx, {
          orgId: ctx.orgId,
          action: 'attachment.added',
          entityType: 'attachment',
          entityId: id,
          after: { fileName: safeFileName(file.originalname), sizeBytes: file.size },
        });
        const { rows: out } = await db.query(`SELECT ${COLS} FROM attachments a JOIN users u ON u.id = a.uploaded_by WHERE a.id = $1`, [
          id,
        ]);
        return out[0];
      });
      sendData(res, attachment, 201);
    } catch (err) {
      await unlink(fullPath).catch(() => undefined); // no orphan file when the database write fails
      throw err;
    }
  },
);

attachmentRoutes.get(
  '/attachments/:attachmentId/download',
  validate({ params: attachmentParams }),
  requireOrg(),
  async (req: Request, res: Response) => {
    const { rows } = await pool.query<{ file_name: string; content_type: string; storage_key: string; size_bytes: number }>(
      'SELECT file_name, content_type, storage_key, size_bytes FROM attachments WHERE org_id = $1 AND id = $2',
      [req.org!.id, (req.valid.params as { attachmentId: string }).attachmentId],
    );
    const a = rows[0];
    if (!a) throw notFound('Attachment');
    res.setHeader('Content-Type', a.content_type);
    res.setHeader('Content-Length', String(a.size_bytes));
    res.setHeader('Content-Disposition', `attachment; filename="${a.file_name}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    createReadStream(path.resolve(env.ATTACHMENTS_DIR, a.storage_key))
      .on('error', () => res.destroy())
      .pipe(res);
  },
);
