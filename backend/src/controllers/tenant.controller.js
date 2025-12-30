const pool = require('../config/db');

exports.getTenantDetails = async (req, res) => {
  try {
    const { tenantId } = req.params;
    const user = req.user;

    if (user.role !== 'super_admin' && user.tenantId !== tenantId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized access'
      });
    }

    const tenantResult = await pool.query(
      `SELECT id, name, subdomain, status, subscription_plan, max_users, max_projects, created_at
       FROM tenants
       WHERE id = $1`,
      [tenantId]
    );

    if (tenantResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Tenant not found'
      });
    }

    const usersCount = await pool.query(
      `SELECT COUNT(*) FROM users WHERE tenant_id = $1`,
      [tenantId]
    );

    const projectsCount = await pool.query(
      `SELECT COUNT(*) FROM projects WHERE tenant_id = $1`,
      [tenantId]
    );

    const tasksCount = await pool.query(
      `SELECT COUNT(*) FROM tasks WHERE tenant_id = $1`,
      [tenantId]
    );

    return res.status(200).json({
      success: true,
      data: {
        ...tenantResult.rows[0],
        stats: {
          totalUsers: Number(usersCount.rows[0].count),
          totalProjects: Number(projectsCount.rows[0].count),
          totalTasks: Number(tasksCount.rows[0].count)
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
exports.updateTenant = async (req, res) => {
  try {
    const { tenantId } = req.params;
    const user = req.user;
    const { name, status, subscription_plan, max_users, max_projects } = req.body;

    // Tenant admin can update ONLY name
    if (user.role === 'tenant_admin') {
      if (user.tenantId !== tenantId) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized access'
        });
      }

      await pool.query(
        `UPDATE tenants SET name = $1, updated_at = NOW() WHERE id = $2`,
        [name, tenantId]
      );

      return res.status(200).json({
        success: true,
        message: 'Tenant updated successfully'
      });
    }

    // Super admin can update everything
    if (user.role === 'super_admin') {
      await pool.query(
        `UPDATE tenants
         SET name = COALESCE($1, name),
             status = COALESCE($2, status),
             subscription_plan = COALESCE($3, subscription_plan),
             max_users = COALESCE($4, max_users),
             max_projects = COALESCE($5, max_projects),
             updated_at = NOW()
         WHERE id = $6`,
        [name, status, subscription_plan, max_users, max_projects, tenantId]
      );

      return res.status(200).json({
        success: true,
        message: 'Tenant updated successfully'
      });
    }

    return res.status(403).json({
      success: false,
      message: 'Forbidden'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

