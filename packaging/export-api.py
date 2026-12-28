#!/usr/bin/env python3
"""Export a reviewed source-only snapshot of the existing CasaOS API project."""
import hashlib
import io
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile

RELEASE = '8.30.1'
DIGESTS = {
    'x64': '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb',
    'arm64': 'e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080',
}
FILES = {'Dockerfile', 'package.json', 'package-lock.json', 'tsconfig.json',
         'compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'}
SOURCE = {'.js', '.ts', '.mjs', '.cjs', '.py'}
DIRS = {'api', 'backend', 'server', 'src', 'lib', 'routes', 'middleware', 'db',
        'http', 'services', 'models', 'utils', 'config', 'controllers', 'app', 'auth'}
SENSITIVE = re.compile(r"""(?ix)
    (?:[a-z][a-z0-9+.-]*://)[^/\s]+@ |
    -----BEGIN\s+[^\n]*PRIVATE\s+KEY |
    (?:password|passwd|secret|api[_-]?key|token|database_url|private_key|client_id|audience)
    ["']?\s*[:=]\s*["'](?!\$\{)[^"'\s]+ |
    \b(?:COPY\s+\S+\s+.*FROM\s+stdin|INSERT\s+INTO\s+songs\b) |
    [A-Za-z0-9+/]{512}
""")


def scanner(work):
    if shutil.which('gitleaks'):
        return shutil.which('gitleaks')
    arch = {'x86_64': 'x64', 'aarch64': 'arm64'}.get(platform.machine())
    if not arch or platform.system() != 'Linux':
        raise SystemExit('Install Gitleaks 8.30.1 and rerun.')
    url = f'https://github.com/gitleaks/gitleaks/releases/download/v{RELEASE}/gitleaks_{RELEASE}_linux_{arch}.tar.gz'
    with urllib.request.urlopen(url, timeout=60) as response:
        data = response.read(40_000_000)
    if hashlib.sha256(data).hexdigest() != DIGESTS[arch]:
        raise SystemExit('Gitleaks checksum mismatch. No archive written.')
    exe = work / 'gitleaks'
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        member = archive.getmember('gitleaks')
        if not member.isfile():
            raise SystemExit('Unexpected scanner package.')
        exe.write_bytes(archive.extractfile(member).read())
    exe.chmod(0o700)
    return str(exe)


def select(root):
    selected = {}
    for base, dirs, files in os.walk(root, followlinks=False):
        dirs[:] = sorted(set(dirs) & DIRS)
        for name in sorted(files):
            path = Path(base) / name
            if path.is_symlink() or not path.is_file() or path.stat().st_nlink != 1:
                continue
            if not re.fullmatch(r'[a-zA-Z0-9_-][a-zA-Z0-9_.-]*', name):
                continue
            if name not in FILES and path.suffix not in SOURCE:
                continue
            if re.search(r'(?i)(?:credential|secret|private|password|backup|dump|\.min\.|\.env\b|^env\.)', name):
                continue
            rel = path.relative_to(root).as_posix()
            if path.stat().st_size > 2_000_000:
                raise SystemExit(f'Oversize file {rel}. Review before sharing.')
            raw = path.read_bytes()
            text = raw.decode('utf-8')
            config = name.endswith(('.yaml','.yml')) or name == 'Dockerfile'
            direct = re.search(r'(?im)(?:password|secret|token|key|database_url|audience)\s*[:=][ \t]*(?![ \t$#])\S+', text)
            if '\x00' in text or SENSITIVE.search(text) or (config and direct):
                raise SystemExit(f'Possible sensitive content in {rel}. No ZIP created. Review a separate sanitized copy.')
            selected[rel] = raw
    if not any(Path(name).suffix in SOURCE for name in selected):
        raise SystemExit('No API source found. Check the Compose project directory.')
    return selected


def main():
    if len(sys.argv) != 2 or not Path(sys.argv[1]).is_dir():
        raise SystemExit('Usage: python3 export-api.py /path/to/api-project')
    root = Path(sys.argv[1]).resolve()
    if root == Path(root.anchor) or root == Path.home():
        raise SystemExit('Select only the API project directory.')
    os.umask(0o077)
    selected = select(root)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp).resolve()
        exe = scanner(work)
        for name, data in selected.items():
            print(name, flush=True)
            result = subprocess.run([exe, 'stdin', '--redact=100', '--no-banner', '--log-level=error'],
                                    input=data, cwd=work, env={'PATH': os.environ.get('PATH', '')})
            if result.returncode:
                raise SystemExit(f'Gitleaks blocked {name} or failed. No ZIP created.')
    print('Review those source files locally for private values. Scanners can miss secrets.')
    if input('Type ZIP to save the reviewed snapshot: ') != 'ZIP':
        raise SystemExit('Cancelled.')
    out = Path.cwd() / 'tracker-api-source.zip'
    with zipfile.ZipFile(out, 'x', compression=zipfile.ZIP_DEFLATED) as z:
        for name, data in selected.items():
            z.writestr('api/' + name, data)
    print(out)


if __name__ == '__main__':
    main()
