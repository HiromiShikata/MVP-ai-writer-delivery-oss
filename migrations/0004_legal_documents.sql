CREATE TABLE LegalDocument (id TEXT PRIMARY KEY, kind TEXT NOT NULL, version INTEGER NOT NULL, body TEXT NOT NULL, effective_from TEXT NOT NULL, UNIQUE(kind, version));
CREATE TABLE UserLegalDocument (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, legal_document_id TEXT NOT NULL, consented_at TEXT NOT NULL, UNIQUE(user_id, legal_document_id));
