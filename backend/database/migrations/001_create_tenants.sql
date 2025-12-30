CREATE TABLE tenants (
  id UUID PRIMARY KEY,
  name VARCHAR NOT NULL,
  subdomain VARCHAR UNIQUE NOT NULL,
  status VARCHAR CHECK (status IN ('active','suspended','trial')),
  subscription_plan VARCHAR CHECK (subscription_plan IN ('free','pro','enterprise')),
  max_users INT,
  max_projects INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
