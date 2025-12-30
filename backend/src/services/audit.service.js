const pool = require('../config/db');
const { v4: uuidv4 } = require('uuid');

async function logAudit({ tenantId, userId, action, entityType, entityId }) {
  await pool.query(
    `INSERT INTO audit_logs
     (id, tenant_id, user_id, action, entity_type, entity_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
    [
      uuidv4(),
      tenantId || null,
      userId || null,
      action,
      entityType,
      entityId
    ]
  );
}

module.exports = { logAudit };
