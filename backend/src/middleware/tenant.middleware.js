module.exports = function (req, res, next) {
  // Super admin can access all tenants
  if (req.user.role !== 'super_admin') {
    req.tenantId = req.user.tenantId;
  }

  next();
};
