# Contributing

Thanks for helping improve `dsh-voice`.

## Before you start

- Search existing issues first; open one for a bug or a scoped feature before sending a PR.
- Keep one change per PR. Refactors that are unrelated to the issue belong in a separate PR.
- For behavior changes, include the failing case and the regression test.
- UI changes need a real DSH screenshot covering layout, alignment and text overlap; component tests alone are not enough.

## Development

Requirements: Node.js 22.19+ or 24+.

```sh
npm ci
npm run build
npm test
node verify-client.mjs
```

Host tests run against `lib/*.js`, so build before testing after changing `src/*.ts`.
The built files in `lib/` are committed because the DSH profile consumes them directly.

## Pull request checklist

- [ ] `npm ci` passes from a clean clone
- [ ] `npm run build` passes
- [ ] `npm test` passes (host + client)
- [ ] `node verify-client.mjs` passes
- [ ] No tokens, credentials, local absolute paths, private conversation dumps or personal data
- [ ] README / CHANGELOG updated when behavior or configuration changes
- [ ] UI change includes a screenshot

## Commit style

Use Conventional Commits, for example:

```text
feat(voice): add explicit read-aloud service for external plugins
fix(highlight): resolve the assistant turn from the replay button
docs(public): scrub local paths before publishing
```

Reference the issue in the commit body and close it with `Closes #N` when the work is complete.

## External plugin integration

Plugins should not rely on `llm/stream` being read globally. Register through
`ctx.get('dsh-voice')` and follow [`docs/AI-INTEGRATION.md`](./docs/AI-INTEGRATION.md).
