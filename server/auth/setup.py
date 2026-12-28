from getpass import getpass
import json
import os
from pathlib import Path
import subprocess
import sys

if not sys.stdin.isatty():
    sys.exit('Run setup interactively on the server.')
os.chdir(Path(__file__).resolve().parent)
username = input('Shared username (3-40 letters, digits, dot, dash or underscore): ').strip()
password = getpass('Shared password (15-128 characters): ')
if password != getpass('Repeat password: '):
    sys.exit('Passwords do not match.')
secret = getpass('Private gateway key (64 random hex characters): ')
connection = getpass('Local tracker_reader PostgreSQL URL: ')
payload = dict(username=username, password=password, secret=secret, connectionString=connection)
subprocess.run(['docker','compose','run','--rm','-T','shared','node','setup.mjs'],
               input=json.dumps(payload).encode(), check=True)
