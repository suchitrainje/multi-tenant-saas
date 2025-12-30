const pool = require('../config/db');
const { v4: uuidv4 } = require('uuid');
const { logAudit } = require('../services/audit.service');

exports.createTask = async (req, res) => {
  try {
    const { projectId } = req.params;
    const { title, description, assignedTo, priority, dueDate } = req.body;
    const requester = req.user;

    if (!title) {
      return res.status(400).json({
        success: false,
        message: 'Task title is required'
      });
    }

    // Verify project belongs to tenant
    const projectResult = await pool.query(
      `SELECT id, tenant_id FROM projects WHERE id = $1`,
      [projectId]
    );

    if (projectResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    const project = projectResult.rows[0];

    if (project.tenant_id !== requester.tenantId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized'
      });
    }

    // Verify assigned user (if provided)
    if (assignedTo) {
      const userCheck = await pool.query(
        `SELECT id FROM users WHERE id = $1 AND tenant_id = $2`,
        [assignedTo, project.tenant_id]
      );

      if (userCheck.rows.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Assigned user must belong to same tenant'
        });
      }
    }

    const taskId = uuidv4();

    await pool.query(
      `INSERT INTO tasks
       (id, project_id, tenant_id, title, description, status, priority, assigned_to, due_date)
       VALUES ($1,$2,$3,$4,$5,'todo',$6,$7,$8)`,
      [
        taskId,
        projectId,
        project.tenant_id,
        title,
        description || null,
        priority || 'medium',
        assignedTo || null,
        dueDate || null
      ]
    );

    await logAudit({
      tenantId: project.tenant_id,
      userId: requester.userId,
      action: 'CREATE_TASK',
      entityType: 'task',
      entityId: taskId
    });

    return res.status(201).json({
      success: true,
      message: 'Task created successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
exports.listTasks = async (req, res) => {
  try {
    const { projectId } = req.params;
    const requester = req.user;

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const status = req.query.status;
    const priority = req.query.priority;

    // Verify project belongs to tenant
    const projectCheck = await pool.query(
      `SELECT id, tenant_id FROM projects WHERE id = $1`,
      [projectId]
    );

    if (projectCheck.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Project not found'
      });
    }

    if (projectCheck.rows[0].tenant_id !== requester.tenantId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized'
      });
    }

    let conditions = `WHERE t.project_id = $1`;
    let params = [projectId];
    let index = 2;

    if (status) {
      conditions += ` AND t.status = $${index++}`;
      params.push(status);
    }

    if (priority) {
      conditions += ` AND t.priority = $${index++}`;
      params.push(priority);
    }

    const tasksResult = await pool.query(
      `
      SELECT t.id, t.title, t.description, t.status, t.priority,
             t.due_date, t.created_at,
             u.full_name AS assigned_to
      FROM tasks t
      LEFT JOIN users u ON t.assigned_to = u.id
      ${conditions}
      ORDER BY t.created_at DESC
      LIMIT $${index++} OFFSET $${index}
      `,
      [...params, limit, offset]
    );

    const countResult = await pool.query(
      `
      SELECT COUNT(*) FROM tasks t
      ${conditions}
      `,
      params
    );

    return res.status(200).json({
      success: true,
      data: {
        tasks: tasksResult.rows,
        pagination: {
          currentPage: page,
          totalTasks: Number(countResult.rows[0].count),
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
exports.updateTaskStatus = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { status } = req.body;
    const requester = req.user;

    const allowedStatuses = ['todo', 'in_progress', 'completed'];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status'
      });
    }

    const taskResult = await pool.query(
      `
      SELECT t.id, t.assigned_to, t.project_id, p.tenant_id, p.created_by
      FROM tasks t
      JOIN projects p ON t.project_id = p.id
      WHERE t.id = $1
      `,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Task not found'
      });
    }

    const task = taskResult.rows[0];

    if (task.tenant_id !== requester.tenantId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized'
      });
    }

    if (
      requester.role !== 'tenant_admin' &&
      requester.userId !== task.assigned_to &&
      requester.userId !== task.created_by
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden'
      });
    }

    await pool.query(
      `UPDATE tasks SET status = $1, updated_at = NOW() WHERE id = $2`,
      [status, taskId]
    );

    return res.status(200).json({
      success: true,
      message: 'Task status updated successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
exports.updateTask = async (req, res) => {
  try {
    const { taskId } = req.params;
    const { title, description, priority, assignedTo, dueDate, status } = req.body;
    const requester = req.user;

    const taskResult = await pool.query(
      `
      SELECT t.id, t.assigned_to, t.project_id,
             p.tenant_id, p.created_by
      FROM tasks t
      JOIN projects p ON t.project_id = p.id
      WHERE t.id = $1
      `,
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Task not found'
      });
    }

    const task = taskResult.rows[0];

    if (task.tenant_id !== requester.tenantId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized'
      });
    }

    if (
      requester.role !== 'tenant_admin' &&
      requester.userId !== task.assigned_to &&
      requester.userId !== task.created_by
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden'
      });
    }

    // Validate assigned user (if provided)
    if (assignedTo !== undefined && assignedTo !== null) {
      const userCheck = await pool.query(
        `SELECT id FROM users WHERE id = $1 AND tenant_id = $2`,
        [assignedTo, task.tenant_id]
      );

      if (userCheck.rows.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Assigned user must belong to same tenant'
        });
      }
    }

    await pool.query(
      `
      UPDATE tasks
      SET title = COALESCE($1, title),
          description = COALESCE($2, description),
          priority = COALESCE($3, priority),
          assigned_to = $4,
          due_date = $5,
          status = COALESCE($6, status),
          updated_at = NOW()
      WHERE id = $7
      `,
      [
        title,
        description,
        priority,
        assignedTo ?? null,
        dueDate ?? null,
        status,
        taskId
      ]
    );

    return res.status(200).json({
      success: true,
      message: 'Task updated successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
