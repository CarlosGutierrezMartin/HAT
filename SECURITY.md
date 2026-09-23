# Security Policy

HAT runs locally, listens only on `127.0.0.1`, requires a local token on every
request and sends no data off the machine. Vulnerabilities in any of these
guarantees are taken seriously.

## Supported versions

HAT has not had a release yet. Until 1.0, only the latest published version
receives security fixes.

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through GitHub's
private vulnerability reporting: open the repository's **Security** tab and
choose **Report a vulnerability**.

Include the affected version or commit, reproduction steps and the impact you
observed. We aim to acknowledge reports within 7 days and to agree on a
disclosure timeline with you.

## Scope

Examples of in-scope issues: bypassing the local token or `Host`/`Origin`
validation, secrets surviving redaction, hash-chain verification that accepts
tampered logs, a hook that can break or hijack an agent session, and path or
command injection in `hat init`.
