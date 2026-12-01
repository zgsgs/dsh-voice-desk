# Security

## Reporting

Please report vulnerabilities privately through GitHub Security Advisories on this
repository. Do not open a public issue with exploit details, credentials or private data.

## Trust boundary

`dsh-voice` exposes local HTTP routes under `/dsh-voice-api`, including
`POST /register` and `POST /speak`. These routes are intended for the local DSH
web server and same-machine plugins. They do not add an authentication layer
beyond the DSH host itself.

Do not expose the DSH web server directly to the public internet or an untrusted
LAN. If you need remote access, put it behind an authenticated reverse proxy or
a private tunnel.

## Secrets

The repository must not contain API keys, tokens, cookies, credentials files,
private conversation exports or local absolute paths. Use environment variables
or the DSH credential store for secrets. If you find a leaked secret, report it
privately and rotate it immediately.
