-- Fictional fixture for the web operation flag e2e suite. All names and addresses are invented.
INSERT INTO delivery_channels (id, tenant_id, name, reader_description)
  SELECT 'ch-alpha', id, 'Sample Channel Alpha', 'Sample reader group A' FROM tenants WHERE slug='example-corp';
INSERT INTO delivery_channels (id, tenant_id, name, reader_description)
  SELECT 'ch-beta', id, 'Sample Channel Beta', 'Sample reader group B' FROM tenants WHERE slug='example-corp';
INSERT INTO integrations (channel_id, mode, endpoint_url, credential_reference, api_token_hash)
  VALUES ('ch-alpha', 'push', 'https://delivery.example.com/hook', NULL, NULL),
         ('ch-beta', 'pull', NULL, NULL, '250,90,15,220,223,119,220,181,234,51,200,181,149,218,98,247:53,208,68,81,94,132,22,4,198,115,220,102,208,238,84,38,82,248,242,62,5,79,140,102,254,90,183,45,17,162,174,108');

INSERT INTO roles (id, tenant_id, name, permissions, fixed)
  SELECT 'role-sample-reviewer', id, 'Sample Reviewer',
    '["writerManagement","reviewerManagement","sourceMaterialManagement","seriesArticleView"]', 0
  FROM tenants WHERE slug='example-corp';

INSERT INTO users (id, email, name, password_hash, status)
  VALUES ('user-sample-b', 'sample-b@example.com', 'Sample User B', 'unused-hash', 'active');
INSERT INTO user_roles (user_id, role_id, status)
  VALUES ('user-sample-b', 'role-sample-reviewer', 'active');

INSERT INTO writers (id, tenant_id, name, persona)
  SELECT 'writer-sample-1', id, 'Sample Writer', 'Invented persona for screen capture' FROM tenants WHERE slug='example-corp';
INSERT INTO style_references (id, writer_id, author, title, source, body)
  VALUES ('sref-1', 'writer-sample-1', 'Sample Author', 'Sample reference article', 'example.com', 'Sample reference body text.');
INSERT INTO style_guides (id, writer_id, version, items, status)
  VALUES ('sg-1', 'writer-sample-1', 1, '[{"aspect":"Tone","policy":"Plain and polite","quote":"Sample quote one."}]', 'confirmed'),
         ('sg-2', 'writer-sample-1', 2, '[{"aspect":"Sentence length","policy":"Short sentences","quote":"Sample quote two."}]', 'draft');

INSERT INTO source_materials (id, tenant_id, kind, title, source, body, imported_at)
  SELECT 'src-1', id, 'note', 'Sample Source Material', 'example.com', 'Sample source body.', '2026-12-01T00:00:00.000Z' FROM tenants WHERE slug='example-corp';

INSERT INTO series (id, tenant_id, writer_id, title, purpose, article_count, plan_status, plan_approved_by, plan_approved_at)
  SELECT 'series-1', id, 'writer-sample-1', 'Sample Series', 'Sample purpose', 2, 'approved', NULL, NULL FROM tenants WHERE slug='example-corp';
INSERT INTO series_channels (series_id, channel_id) VALUES ('series-1', 'ch-alpha'), ('series-1', 'ch-beta');
INSERT INTO articles (id, series_id, writer_id, sequence, aim, status)
  VALUES ('article-1', 'series-1', 'writer-sample-1', 1, 'Sample aim one', 'approved'),
         ('article-2', 'series-1', 'writer-sample-1', 2, 'Sample aim two', 'approved');
INSERT INTO revisions (id, article_id, number, title, body, evidences, created_by, approved_by, approved_at)
  VALUES ('rev-1', 'article-1', 1, 'Sample Article One', 'Sample article one body.', '[]', NULL, NULL, NULL),
         ('rev-2', 'article-2', 1, 'Sample Article Two', 'Sample article two body.', '[]', NULL, NULL, NULL);
-- Approve the latest revision of article-2 so that a held delivery can be rescheduled.
UPDATE revisions SET approved_by=(SELECT id FROM users WHERE email='owner@example.com'), approved_at='2026-12-01T00:00:00.000Z' WHERE id='rev-2';
INSERT INTO deliveries (id, article_id, channel_id, scheduled_at, status, sent_revision_id, sent_count, open_count, click_count, application_count, attempts, next_attempt_at, lease_until)
  VALUES ('delivery-1', 'article-1', 'ch-alpha', '2027-01-10T09:00:00.000Z', 'scheduled', NULL, 0, 0, 0, 0, 0, NULL, NULL),
         ('delivery-2', 'article-2', 'ch-beta', '2027-01-12T09:00:00.000Z', 'onHold', NULL, 0, 0, 0, 0, 0, NULL, NULL);
