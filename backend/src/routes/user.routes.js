const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/auth.middleware');
const userController = require('../controllers/user.controller');

router.post('/', authMiddleware, userController.createUser);
router.get('/', authMiddleware, userController.listUsers);
router.put('/:userId', authMiddleware, userController.updateUser);
router.delete('/:userId', authMiddleware, userController.deleteUser);
module.exports = router;
