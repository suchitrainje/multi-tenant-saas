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
exports.listProjects = async (req, res) => {
  try {
    const requester = req.user;

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const search = req.query.search || '';

    const projectsResult = await pool.query(
      `
      SELECT p.id, p.name, p.description, p.status, p.created_at,
             u.full_name AS created_by,
             COUNT(t.id) AS task_count,
             COUNT(CASE WHEN t.status = 'completed' THEN 1 END) AS completed_tasks
      FROM projects p
      LEFT JOIN users u ON p.created_by = u.id
      LEFT JOIN tasks t ON t.project_id = p.id
      WHERE p.tenant_id = $1
        AND p.name ILIKE $2
      GROUP BY p.id, u.full_name
      ORDER BY p.created_at DESC
      LIMIT $3 OFFSET $4
      `,
      [requester.tenantId, `%${search}%`, limit, offset]
    );

    const countResult = await pool.query(
      `SELECT COUNT(*) FROM projects WHERE tenant_id = $1 AND name ILIKE $2`,
      [requester.tenantId, `%${search}%`]
    );

    return res.status(200).json({
      success: true,
      data: {
        projects: projectsResult.rows,
        pagination: {
          currentPage: page,
          totalProjects: Number(countResult.rows[0].count),
          totalPages: Math.ceil(countResult.rows[0].count / limit),
          limit
        }
      }
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
exports.updateProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { name, description, status } = req.body;
    const requester = req.user;

    const result = await pool.query(
      `SELECT id, tenant_id, created_by FROM projects WHERE id = $1`,
      [projectId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    const project = result.rows[0];

    if (project.tenant_id !== requester.tenantId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized'
      });
    }

    if (
      requester.role !== 'tenant_admin' &&
      project.created_by !== requester.userId
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden'
      });
    }

    await pool.query(
      `UPDATE projects
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           status = COALESCE($3, status),
           updated_at = NOW()
       WHERE id = $4`,
      [name, description, status, projectId]
    );

    return res.status(200).json({
      success: true,
      message: 'Project updated successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
exports.deleteProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const requester = req.user;

    const result = await pool.query(
      `SELECT id, tenant_id, created_by FROM projects WHERE id = $1`,
      [projectId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    const project = result.rows[0];

    if (project.tenant_id !== requester.tenantId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized'
      });
    }

    if (
      requester.role !== 'tenant_admin' &&
      project.created_by !== requester.userId
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden'
      });
    }

    // Cascade delete tasks (safe)
    await pool.query(
      `DELETE FROM tasks WHERE project_id = $1`,
      [projectId]
    );

    // Delete project
    await pool.query(
      `DELETE FROM projects WHERE id = $1`,
      [projectId]
    );

    return res.status(200).json({
      success: true,
      message: 'Project deleted successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
