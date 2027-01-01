CREATE TABLE signup_requests (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, owner_name TEXT NOT NULL, tenant_name TEXT NOT NULL, password_hash TEXT NOT NULL, terms_of_service_version INTEGER NOT NULL, privacy_policy_version INTEGER NOT NULL, specified_commercial_transactions_version INTEGER NOT NULL, consented_at TEXT NOT NULL, expires_at TEXT NOT NULL, status TEXT NOT NULL, verified_at TEXT, requested_at TEXT NOT NULL, client_ip TEXT NOT NULL);
CREATE INDEX signup_requests_email_requested_at ON signup_requests (email, requested_at);
CREATE INDEX signup_requests_client_ip_requested_at ON signup_requests (client_ip, requested_at);
CREATE INDEX signup_requests_requested_at ON signup_requests (requested_at);
