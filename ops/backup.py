"""FILO: encrypted logical snapshot. Linux, PostgreSQL 17+, age."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import tempfile
from urllib.parse import quote
from urllib.request import build_opener, HTTPRedirectHandler, Request
import zipfile

SCHEMAS = ('public', 'filo_private', 'auth', 'storage')
HOST = 'rmpwhiwcmbgmkarunlwc.supabase.co'


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def ram():
    if sp.check_output(['findmnt','-no','FSTYPE','-T','/dev/shm']).strip() != b'tmpfs':
        raise ValueError('tmpfs required')
    return '/dev/shm'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def download(row, target, key, fixtures):
    parts = [row['bucket_id'], *row['name'].split('/')]
    if any(p in ('', '.', '..') for p in parts):
        raise ValueError('unsafe path')
    if fixtures:
        source = fixtures.joinpath(*parts).resolve(strict=True)
        if not source.is_relative_to(fixtures.resolve()):
            raise ValueError('outside fixture')
        shutil.copyfile(source, target)
    else:
        url = 'https://' + HOST + '/storage/v1/object/authenticated/' + '/'.join(quote(p, safe='') for p in parts)
        req = Request(url, headers={'apikey': key, 'Authorization': 'Bearer ' + key})
        with build_opener(NoRedirect()).open(req, timeout=60) as response, target.open('xb') as out:
            if response.status != 200:
                raise ValueError('incomplete object')
            shutil.copyfileobj(response, out)
    if target.stat().st_size != int(row['metadata']['size']):
        raise ValueError('size mismatch')


def snapshot(args, work):
    lab = args.fixtures
    for name in ('PGHOSTADDR', 'PGSERVICE', 'PGSERVICEFILE', 'PGOPTIONS', 'PGPASSWORD'):
        os.environ.pop(name, None)
    if lab:
        if not os.environ.get('PGHOST','').startswith('/dev/shm/') or os.environ.get('PGDATABASE') != 'filo_lab':
            raise ValueError('local lab only')
        key = None
    else:
        if not args.authorized or os.environ.get('PGHOST') != 'db.' + HOST:
            raise ValueError('explicit authorization and direct FILO host required')
        os.environ['PGSSLMODE'] = 'verify-full'
        key = args.key_file.read_text().strip()

    def sql(query):
        return sp.check_output(['psql','-XAtqw','-v','ON_ERROR_STOP=1','-c',query], stderr=sp.DEVNULL)

    def inventory():
        return sql('SELECT row_to_json(o) FROM storage.objects o ORDER BY id')

    for schema in SCHEMAS:
        if sql(f"SELECT to_regnamespace('{schema}') IS NOT NULL").strip() != b't':
            raise ValueError('missing schema')
    objects = inventory()
    roles = sql("SELECT json_agg(rolname) FROM pg_roles WHERE rolname !~ '^pg_'")
    dump = work/'database.dump'
    sp.run(['pg_dump','-w','-Fc','--strict-names', *['-n'+s for s in SCHEMAS],
            '-f',str(dump)], check=True, stderr=sp.DEVNULL)
    manifest = dict(version=1, roles=json.loads(roles), database=digest(dump), files=[])
    for line in objects.splitlines():
        row = json.loads(line)
        file = work/str(len(manifest['files']))
        download(row, file, key, lab)
        manifest['files'].append(dict(bucket=row['bucket_id'], name=row['name'],
            metadata=row['metadata'], sha256=digest(file)))
    if inventory() != objects:
        raise ValueError('Storage changed')
    (work/'manifest.json').write_text(json.dumps(manifest))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('destination', type=Path)
    parser.add_argument('recipient')
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--fixtures', type=Path)
    mode.add_argument('--authorized', action='store_true')
    parser.add_argument('--key-file', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    dest = args.destination.resolve()
    folder = dest.parent
    if (dest.suffix != '.age' or folder.stat().st_mode & 0o077 or folder.stat().st_uid != os.getuid()
            or any((p/'.git').exists() for p in (folder,*folder.parents)) or dest.exists()):
        raise ValueError('use new .age in private folder outside Git')
    if args.authorized and (not args.key_file or args.key_file.stat().st_mode & 0o077):
        raise ValueError('private key file required')
    with tempfile.TemporaryDirectory(dir=ram()) as temp, tempfile.TemporaryDirectory(dir=folder) as output:
        work = Path(temp)
        snapshot(args, work)
        encrypted = Path(output)/'bundle'
        with sp.Popen(['age','-r',args.recipient,'-o',str(encrypted)], stdin=sp.PIPE) as proc:
            with proc.stdin, zipfile.ZipFile(proc.stdin,'w') as archive:
                for file in work.iterdir():
                    archive.write(file,file.name)
            if proc.wait():
                raise ValueError('encryption failed')
        os.link(encrypted, dest)
        print('SHA256', digest(dest))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('Backup failed. Check permissions, source, inventory and available memory.') from None
