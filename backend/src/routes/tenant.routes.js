const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/auth.middleware');
const tenantController = require('../controllers/tenant.controller');

router.get('/:tenantId', authMiddleware, tenantController.getTenantDetails);
router.put('/:tenantId', authMiddleware, tenantController.updateTenant);
router.get('/', authMiddleware, tenantController.listTenants);

module.exports = router;
