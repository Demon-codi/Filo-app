#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
export PYTHONDONTWRITEBYTECODE=1
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGPORT PGOPTIONS PGPASSWORD PGPASSFILE
work=$(mktemp -d /dev/shm/filo-test.XXXXXXXX)
target=
cleanup(){
  for dir in "$work" "$target"; do
    [[ -n "$dir" ]] || continue
    if [[ -e "$dir/pg/postmaster.pid" ]]; then pg_ctl -D "$dir/pg" -w stop >/dev/null || continue; fi
    case "$dir" in
      /dev/shm/filo-test.*) rm -rf -- "$dir";;
      /dev/shm/filo-restore-*/data) rm -rf -- "$dir"; rmdir "$(dirname "$dir")";;
    esac
  done
}
trap cleanup EXIT
export PGHOST=$work PGUSER=postgres PGDATABASE=filo_lab
initdb -D "$work/pg" -U postgres -A trust --locale=C -E UTF8 >/dev/null
pg_ctl -D "$work/pg" -o "-k $work -c listen_addresses=''" -l "$work/log" -w start >/dev/null
createdb filo_lab
mkdir "$work/test"
cp tests/lab/filo.jpg "$work/test/photo.jpg"
psql -Xq -v ON_ERROR_STOP=1 -v bytes="$(stat -c%s "$work/test/photo.jpg")" <<'SQL'
CREATE SCHEMA auth;
CREATE SCHEMA filo_private;
CREATE SCHEMA storage;
CREATE ROLE customer;
CREATE TABLE auth.users(id int PRIMARY KEY);
INSERT INTO auth.users VALUES (1),(2);
CREATE TABLE auth.identities(user_id int REFERENCES auth.users);
INSERT INTO auth.identities VALUES(1);
CREATE TABLE public.appointments(owner_id int REFERENCES auth.users);
INSERT INTO public.appointments VALUES (1),(2);
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON public.appointments FOR SELECT TO customer USING(owner_id=1);
GRANT SELECT ON public.appointments TO customer;
CREATE TABLE storage.objects(id int PRIMARY KEY,bucket_id text,name text,metadata jsonb);
INSERT INTO storage.objects VALUES(1,'test','photo.jpg',jsonb_build_object('size',:bytes,'mimetype','image/jpeg'));
SQL
age-keygen -o "$work/key" 2>/dev/null
file=$work/test.age
sha=$(python3 ops/backup.py "$file" "$(age-keygen -y "$work/key")" --fixtures "$work" | cut -d' ' -f2)
[[ $(stat -c%a "$file") == 600 ]]
if python3 ops/restore.py "$file" "$work/key" invalid 2>/dev/null; then exit 1; fi
age-keygen -o "$work/other" 2>/dev/null
if python3 ops/restore.py "$file" "$work/other" "$sha" 2>/dev/null; then exit 1; fi
if python3 ops/backup.py "$work/missing.age" "$(age-keygen -y "$work/key")" --fixtures "$work/test" 2>/dev/null; then exit 1; fi
[[ ! -e "$work/missing.age" ]]
target=$(python3 ops/restore.py "$file" "$work/key" "$sha")
pg_ctl -D "$target/pg" -l "$work/recovery.log" -w start >/dev/null
export PGHOST=$target PGDATABASE=postgres
[[ $(psql -XqAt -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM auth.users; SELECT count(*) FROM auth.identities; SET ROLE customer; SELECT owner_id FROM appointments') == $'2\n1\n1' ]]
cmp "$work/test/photo.jpg" "$target/objects/0"
echo 'OK: encrypted backup, checksum rejection, Auth, RLS, Storage'
