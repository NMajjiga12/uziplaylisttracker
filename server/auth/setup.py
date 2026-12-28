"""Read private settings on CasaOS and send them to the setup container over stdin."""
import argparse
from getpass import getpass
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent
FIELDS = {'SHARED_USERNAME', 'SHARED_PASSWORD', 'GATEWAY_SECRET', 'DB_PASSWORD', 'DATABASE_URL'}


def parse_file(text):
    values = {}
    for number, line in enumerate(text.splitlines(), 1):
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        key, separator, value = line.partition('=')
        key = key.strip()
        if not separator or key not in FIELDS or key in values:
            raise ValueError(f'Line {number} has an unknown, malformed or duplicate field.')
        values[key] = value if key.endswith('PASSWORD') else value.strip()
    for key in ('SHARED_USERNAME', 'SHARED_PASSWORD', 'GATEWAY_SECRET'):
        if not values.get(key):
            raise ValueError(f'Fill in {key} in credentials.txt.')
    raw = values.get('DB_PASSWORD')
    connection = values.get('DATABASE_URL')
    if bool(raw) == bool(connection):
        raise ValueError('Fill in either DB_PASSWORD or DATABASE_URL, leaving the other blank.')
    if raw:
        connection = 'postgresql://tracker_reader:' + quote(raw, safe='') + '@127.0.0.1:55432/tracker'
    return dict(username=values['SHARED_USERNAME'], password=values['SHARED_PASSWORD'],
                secret=values['GATEWAY_SECRET'], connectionString=connection)


def from_file():
    path = ROOT / 'credentials.txt'
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 16384:
            raise ValueError('Use a regular, unlinked credentials.txt file under 16 KiB.')
        if info.st_mode & 0o077:
            raise ValueError('Restrict the file first with chmod 600 credentials.txt.')
        return parse_file(f.read(16385).decode('utf-8-sig'))


def interactive():
    if not sys.stdin.isatty():
        raise ValueError('Interactive mode requires a terminal.')
    username = input('Shared username: ').strip()
    password = getpass('Shared password (15-128 characters): ')
    if password != getpass('Repeat password: '):
        raise ValueError('Passwords do not match.')
    return dict(username=username, password=password, secret=getpass('Private gateway key: '),
                connectionString=getpass('Local tracker_reader PostgreSQL URL: ').strip())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--interactive', action='store_true', help='Prompt instead of reading credentials.txt')
    parser.add_argument('--check', action='store_true', help='Check settings and database access without saving')
    args = parser.parse_args()
    try:
        payload = interactive() if args.interactive else from_file()
    except UnicodeError:
        sys.exit('Save credentials.txt as UTF-8.')
    except OSError:
        sys.exit('Cannot open credentials.txt beside setup.py. Copy credentials.example.txt or use --interactive.')
    except ValueError as error:
        sys.exit(str(error))
    payload['checkOnly'] = args.check
    try:
        result = subprocess.run(['docker','compose','run','--rm','--no-deps','-T','shared','node','setup.mjs'],
                                input=json.dumps(payload).encode(), cwd=ROOT)
    except OSError:
        sys.exit('Cannot run Docker Compose. Run setup from the CasaOS host terminal.')
    if result.returncode:
        sys.exit('Setup stopped. Check the message above. Rebuild the shared image after updating the ZIP.')


if __name__ == '__main__':
    main()
