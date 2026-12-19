import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Keep the archive inside the destination container's tmpfs.
export function checkRestore(compose,cluster=false){
  const port=cluster?'5433':'5432';
  compose(['exec','-T','-u','postgres','db','sh','-ec',`
    umask 077
    backup="$PGDATA/filo-test.dump"
    pg_dump -U postgres --format=custom --file="$backup" postgres
    createdb -p ${port} -U postgres -T template0 filo_restore
    pg_restore -p ${port} --exit-on-error --single-transaction -U postgres -d filo_restore "$backup"
  `]);
  // Compare the actual DDL (including constraints, triggers, owners, grants
  // and function bodies). Only strip pg_dump's per-run random psql guard.
  // The normalized files are never executed or copied out of this container.
  compose(['exec','-T','-u','postgres','db','sh','-ec',String.raw`
    umask 077
    for database in postgres filo_restore; do
      if [ "$database" = postgres ]; then
        pg_dump -U postgres --schema-only --file="$PGDATA/schema.sql" postgres
      else
        pg_dump -p ${port} -U postgres --schema-only --file="$PGDATA/schema.sql" filo_restore
      fi
      sed -E '/^\\(un)?restrict [[:alnum:]]+$/d' "$PGDATA/schema.sql" > "$PGDATA/$database.ddl"
      test -s "$PGDATA/$database.ddl"
    done
    cmp -s "$PGDATA/postgres.ddl" "$PGDATA/filo_restore.ddl" || {
      echo "Restored schema, ownership or grants differ" >&2
      exit 1
    }
  `]);
  const fingerprint = name => compose([
    'exec','-T','-u','postgres','db','psql','-p',name==='postgres'?'5432':port,'-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d',name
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
  console.log('Isolated PostgreSQL restore matched schema, grants, rows and policies');
  const restoredCheck = file => compose([
    'exec','-T','-u','postgres','db','psql','-p',port,'-X','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','filo_restore'
  ],readFileSync(new URL(file,import.meta.url),'utf8'));
  restoredCheck('private-access.sql');
  restoredCheck('restore-access.sql');
  assert.ok(fingerprint('filo_restore')===restored,'Restore rehearsal changed the recovered rows');
  console.log('Restored role isolation, booking, conflict, notices, cancellation and MFA policies passed. Rehearsal rolled back.');
}
