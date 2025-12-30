const pool = require('../config/db');
const { v4: uuidv4 } = require('uuid');
const { logAudit } = require('../services/audit.service');

exports.createProject = async (req, res) => {
  try {
    const { name, description } = req.body;
    const requester = req.user;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Project name is required'
      });
    }

    const tenantId = requester.tenantId;

    // Check project limit
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM projects WHERE tenant_id = $1`,
      [tenantId]
    );

    const tenantResult = await pool.query(
      `SELECT max_projects FROM tenants WHERE id = $1`,
      [tenantId]
    );

    if (Number(countResult.rows[0].count) >= tenantResult.rows[0].max_projects) {
      return res.status(403).json({
        success: false,
        message: 'Project limit reached'
      });
    }

    const projectId = uuidv4();

    await pool.query(
      `INSERT INTO projects
       (id, tenant_id, name, description, status, created_by)
       VALUES ($1,$2,$3,$4,'active',$5)`,
      [projectId, tenantId, name, description || null, requester.userId]
    );

    await logAudit({
      tenantId,
      userId: requester.userId,
      action: 'CREATE_PROJECT',
      entityType: 'project',
      entityId: projectId
    });

    return res.status(201).json({
      success: true,
      message: 'Project created successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
