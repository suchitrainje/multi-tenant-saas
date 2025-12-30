const pool = require('../config/db');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const { logAudit } = require('../services/audit.service');

exports.createUser = async (req, res) => {
  try {
    const { email, password, fullName, role } = req.body;
    const requester = req.user;

    if (!email || !password || !fullName || !role) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required'
      });
    }

    // Only tenant_admin or super_admin
    if (!['tenant_admin', 'super_admin'].includes(requester.role)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden'
      });
    }

    const tenantId = requester.tenantId;

    // Check tenant user limit
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM users WHERE tenant_id = $1`,
      [tenantId]
    );

    const tenantResult = await pool.query(
      `SELECT max_users FROM tenants WHERE id = $1`,
      [tenantId]
    );

    if (Number(countResult.rows[0].count) >= tenantResult.rows[0].max_users) {
      return res.status(400).json({
        success: false,
        message: 'User limit reached'
      });
    }

    // Check duplicate email
    const existingUser = await pool.query(
      `SELECT id FROM users WHERE tenant_id = $1 AND email = $2`,
      [tenantId, email]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'User already exists'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = uuidv4();

    await pool.query(
      `INSERT INTO users
       (id, tenant_id, email, password_hash, full_name, role, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,true)`,
      [userId, tenantId, email, hashedPassword, fullName, role]
    );

    await logAudit({
      tenantId,
      userId: requester.userId,
      action: 'CREATE_USER',
      entityType: 'user',
      entityId: userId
    });

    return res.status(201).json({
      success: true,
      message: 'User created successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
exports.listUsers = async (req, res) => {
  try {
    const requester = req.user;

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    let tenantId = requester.tenantId;

    // Super admin can specify tenantId
    if (requester.role === 'super_admin' && req.query.tenantId) {
      tenantId = req.query.tenantId;
    }

    const usersResult = await pool.query(
      `SELECT id, email, full_name, role, is_active, created_at
       FROM users
       WHERE tenant_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [tenantId, limit, offset]
    );

    const countResult = await pool.query(
      `SELECT COUNT(*) FROM users WHERE tenant_id = $1`,
      [tenantId]
    );

    return res.status(200).json({
      success: true,
      data: {
        users: usersResult.rows,
        pagination: {
          currentPage: page,
          totalUsers: Number(countResult.rows[0].count),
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
exports.updateUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const { role, is_active } = req.body;
    const requester = req.user;

    // Get target user
    const userResult = await pool.query(
      `SELECT id, tenant_id, role FROM users WHERE id = $1`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const targetUser = userResult.rows[0];

    // Tenant admin rules
    if (requester.role === 'tenant_admin') {
      if (targetUser.tenant_id !== requester.tenantId) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized'
        });
      }

      if (targetUser.role === 'super_admin') {
        return res.status(403).json({
          success: false,
          message: 'Cannot modify super admin'
        });
      }
    }

    // Update user
    await pool.query(
      `UPDATE users
       SET role = COALESCE($1, role),
           is_active = COALESCE($2, is_active),
           updated_at = NOW()
       WHERE id = $3`,
      [role, is_active, userId]
    );

    return res.status(200).json({
      success: true,
      message: 'User updated successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
exports.deleteUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const requester = req.user;

    // Get target user
    const result = await pool.query(
      `SELECT id, tenant_id, role FROM users WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const targetUser = result.rows[0];

    // Prevent self-delete
    if (requester.userId === userId) {
      return res.status(403).json({
        success: false,
        message: 'You cannot delete yourself'
      });
    }

    // Tenant admin rules
    if (requester.role === 'tenant_admin') {
      if (targetUser.tenant_id !== requester.tenantId) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized'
        });
      }

      if (targetUser.role === 'super_admin') {
        return res.status(403).json({
          success: false,
          message: 'Cannot delete super admin'
        });
      }
    }

    // Unassign tasks (important)
    await pool.query(
      `UPDATE tasks SET assigned_to = NULL WHERE assigned_to = $1`,
      [userId]
    );

    // Delete user
    await pool.query(
      `DELETE FROM users WHERE id = $1`,
      [userId]
    );

    return res.status(200).json({
      success: true,
      message: 'User deleted successfully'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};
