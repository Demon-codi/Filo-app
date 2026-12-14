import assert from 'node:assert/strict';

// The archive and both databases live only in the fresh db container's tmpfs.
export function checkRestore(compose){
  compose(['exec','-T','db','sh','-ec',`
    umask 077
    backup="$PGDATA/filo-test.dump"
    pg_dump -U postgres --format=custom --file="$backup" postgres
    createdb -U postgres -T template0 filo_restore
    pg_restore --exit-on-error --single-transaction -U postgres -d filo_restore "$backup"
  `]);
  const fingerprint = name => compose([
    'exec','-T','db','psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d',name
  ], String.raw`
    -- Compare the full synthetic contents without returning rows or session material.
    SELECT format(
      'SELECT %L, count(*), md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t))::text, %L)) FROM %I.%I t;',
      schemaname||'.'||tablename, '[]', schemaname, tablename)
    FROM pg_tables WHERE schemaname IN ('public','filo_private','auth','storage')
    ORDER BY schemaname,tablename
    \gexec
    SELECT 'policies', count(*), md5(jsonb_agg(to_jsonb(p) ORDER BY schemaname,tablename,policyname)::text)
    FROM pg_policies p WHERE schemaname IN ('public','filo_private','storage');
    SELECT 'rls',count(*) FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity;
  `, 'fingerprint');
  const original=fingerprint('postgres');
  const restored=fingerprint('filo_restore');
  assert.match(original,/^public\.bookings\|[1-9]/m);
  assert.match(original,/^auth\.users\|5\|/m);
  assert.match(original,/^rls\|0$/m);
  assert.ok(original===restored,'Restored data, RLS or policies differ');
  console.log('Isolated PostgreSQL restore matched synthetic rows and policies');
}
