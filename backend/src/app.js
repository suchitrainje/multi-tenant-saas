const express = require('express');
const cors = require('cors');
const tenantRoutes = require('./routes/tenant.routes');
const userRoutes = require('./routes/user.routes');
const app = express();

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true
}));

app.use(express.json());

// 👇 THIS PART IS REQUIRED
const authRoutes = require('./routes/auth.routes');
app.use('/api/auth', authRoutes);

// health check
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    database: 'connected'
  });
});
app.use('/api/tenants', tenantRoutes);
app.use('/api/users', userRoutes);
module.exports = app;
