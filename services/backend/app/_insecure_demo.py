"""INSECURE DEMO — DO NOT MERGE, DO NOT IMPORT, DO NOT DEPLOY.

This module exists ONLY on the `vulnerable-demo` branch. Every function is
deliberately unsafe so the security pipeline has something real to catch:
Semgrep (SAST) should flag the command injection, SQL injection, weak hash,
and eval; Semgrep p/secrets and gitleaks should flag the hardcoded token.

It is never imported by the application.
"""

import hashlib
import sqlite3
import subprocess

# Hardcoded secret — secret scanning should flag this.
DEMO_API_TOKEN = "demo_tok_7f3b9c2e8a1d4f6b0c5e9a2d7b4f1c8e"  # noqa


def run_command(user_input: str) -> bytes:
    # Command injection: shell=True with untrusted input.
    return subprocess.check_output(user_input, shell=True)


def lookup_user(conn: sqlite3.Connection, name: str) -> list:
    # SQL injection: query built by string formatting.
    query = "SELECT * FROM users WHERE name = '%s'" % name
    return conn.execute(query).fetchall()


def hash_password(password: str) -> str:
    # Weak hashing: MD5 for passwords.
    return hashlib.md5(password.encode()).hexdigest()


def evaluate(expression: str) -> object:
    # Code injection: eval of untrusted input.
    return eval(expression)
