"""Configure the optional admin without changing the shared login."""
from getpass import getpass
import json
from pathlib import Path
import subprocess

username = input("Separate admin username: ").strip()
password = getpass("Admin password (15-128 characters): ")
if password != getpass("Repeat admin password: "):
    raise SystemExit("Passwords differ.")
db = getpass("Database password for tracker_editor: ")
result = subprocess.run(
    ["docker", "compose", "run", "--rm", "-T", "shared", "node", "admin.mjs"],
    cwd=Path(__file__).resolve().parent,
    input=json.dumps(dict(username=username, password=password, db=db)), text=True)
raise SystemExit(result.returncode)
