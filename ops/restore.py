"""Restore only to a newly initialized, socket-only cluster in RAM."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import tempfile
import zipfile
from backup import digest, ram


def run(*cmd, **kw):
    return sp.run(cmd, check=True, stdout=sp.PIPE, stderr=sp.DEVNULL, **kw).stdout


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('archive', type=Path)
    parser.add_argument('identity', type=Path)
    parser.add_argument('sha256')
    args = parser.parse_args()
    os.umask(0o077)
    for name in list(os.environ):
        if name.startswith('PG'):
            del os.environ[name]
    if args.identity.stat().st_mode & 0o077:
        raise ValueError('identity permissions')
    with tempfile.TemporaryDirectory(dir=ram()) as temp:
        copy = Path(temp)/'copy.age'
        shutil.copyfile(args.archive, copy)
        if digest(copy) != args.sha256:
            raise ValueError('wrong archive')
        bundle = Path(temp)/'bundle'
        run('age','-d','-i',args.identity,'-o',bundle,copy)
        root = Path(temp)/'recovery'
        root.mkdir()
        files = root/'objects'
        files.mkdir()
        dump = Path(temp)/'db'
        with zipfile.ZipFile(bundle) as archive:
            meta = archive.read('manifest.json')
            manifest = json.loads(meta)
            if manifest['version'] != 1:
                raise ValueError('version')
            (root/'manifest.json').write_bytes(meta)

            def extract(name, path, checksum):
                with archive.open(name) as src, path.open('xb') as dst:
                    shutil.copyfileobj(src,dst)
                if digest(path) != checksum:
                    raise ValueError('checksum')

            extract('database.dump',dump,manifest['database'])
            for i, item in enumerate(manifest['files']):
                extract(str(i),files/str(i),item['sha256'])

        db = root/'pg'
        run('initdb','-D',db,'-U','postgres','-A','trust','--locale=C','-E','UTF8')
        with (db/'postgresql.conf').open('a') as conf:
            conf.write(f"\nlisten_addresses = ''\nunix_socket_directories = '{root}'\n")
        ctl = ['pg_ctl','-D',db,'-w']
        run(*ctl,'-l',Path(temp)/'server.log','start')
        os.environ.update(PGHOST=str(root), PGUSER='postgres', PGDATABASE='postgres')
        try:
            roles = ''.join('CREATE ROLE "' + r.replace('"','""') + '" NOLOGIN;\n'
                            for r in manifest['roles'] if r != 'postgres')
            sql = ['psql','-XAtqw','-v','ON_ERROR_STOP=1']
            run(*sql,input=roles.encode())
            run(*sql,'-c','CREATE SCHEMA extensions; CREATE EXTENSION btree_gist WITH SCHEMA extensions')
            # template0 already supplies public and its default USAGE grant.
            toc = run('pg_restore','-l',dump).splitlines(keepends=True)
            plan = Path(temp)/'restore.list'
            plan.write_bytes(b''.join(line for line in toc if line.split()[3:6] != [b'SCHEMA',b'-',b'public']))
            run('pg_restore','-L',plan,'-w','-e','-1','-d','postgres',dump)
            rows = run(*sql,'-c','SELECT row_to_json(o) FROM storage.objects o ORDER BY id')
            objects = [(o['bucket_id'],o['name'],o['metadata']) for o in map(json.loads,rows.splitlines())]
            if objects != [(o['bucket'],o['name'],o['metadata']) for o in manifest['files']]:
                raise ValueError('inventory')
            run(*sql,'-c','SELECT 1 FROM auth.users LIMIT 0')
        finally:
            run(*ctl,'stop')
        # A stopped cluster and private object tree remain only after success.
        result = Path(tempfile.mkdtemp(dir=ram(),prefix='filo-restore-'))
        with (db/'postgresql.conf').open('a') as conf:
            conf.write(f"unix_socket_directories = '{result}/data'\n")
        root.rename(result/'data')
        print(result/'data')


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('Restore failed. Check archive, identity, PostgreSQL compatibility and RAM.') from None
