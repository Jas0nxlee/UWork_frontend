-- From the empty Host database created by the v0.1.2 repositories at origin.json commit.
-- Only migration timestamps are normalized.
INSERT INTO tasks_schema_migration (id, checksum, time_applied) VALUES
  ('0001_adopt_task_schema', '3e8337b015d94b05dd31a6003f3acc649e821794cfa288bc0af3022698bd4d17', 0),
  ('0002_provider_selection', '7244ef7c351f8d02750ab1953fff09f493a71befbf1b6e2d4bab726b0c6b48fc', 0),
  ('0003_official_glm_selection', '8987adb50ae412a46c294141c1af89ccfc252f22d41351bdf4c7528f56edc8b4', 0),
  ('0004_project_execution_scopes', 'caae5e91fc3abfeee6508f782890ad8d67cebeb80611775d39dc13a7e6fea3f0', 0),
  ('0006_task_group_admissions', '0af559d04bb3f1a1dab12d6533d59292d232b09ea3ef3ef6ca3c9373bd663019', 0);
INSERT INTO schema_migration (id, checksum, app_version, applied_at) VALUES
  ('0005_projects', 'ac00a61c7c45a5ceb3814b1487901372c5580eb6eb8d31bde5bcdfbd1ed0f0da', '3.12.0', 0),
  ('0006_default_workspace_tasks', '688bfe3cb7548ffb5ccbade2f5d71c05b14452a2aa32e5ace2e60f313680eaa4', '3.12.0', 0),
  ('0007_initial_workspace_order', 'cac45e440b4b54f588d7611bd1512232e18dda3c87144949568e45251edbcf1b', '3.16.2', 0);
