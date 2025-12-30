const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/auth.middleware');
const tenantController = require('../controllers/tenant.controller');

router.get('/:tenantId', authMiddleware, tenantController.getTenantDetails);

module.exports = router;
