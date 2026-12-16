-- Check the effective rights of browser roles without reading application rows.
-- RLS without a client policy denies access. Do not add a policy to silence an advisory.
DO $$
BEGIN
  IF NOT (
    SELECT count(*) = 4 AND bool_and(
      c.relrowsecurity AND NOT r.rolsuper AND NOT r.rolbypassrls
      AND NOT pg_has_role(r.oid,c.relowner,'USAGE')
      AND NOT has_table_privilege(r.oid,c.oid,
        'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
      AND NOT has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
    )
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN pg_catalog.pg_roles r
    WHERE n.nspname='filo_private' AND c.relname IN ('push_outbox','rate_requests')
      AND c.relkind='r' AND r.rolname IN ('anon','authenticated')
  ) THEN
    RAISE EXCEPTION 'Private table or browser role access differs from the expected isolation';
  END IF;
END $$;
