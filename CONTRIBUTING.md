# Contributing to YamForms

Thanks for helping. The project is young, so small, focused changes are easiest to review.

For a large change, open an issue first. [SPEC.md](SPEC.md) describes the intended behavior and lists open decisions.

## Setup

You need Node.js 24.

```sh
corepack pnpm install
corepack pnpm test   # builds, then runs the tests
corepack pnpm playground   # try the form in a browser
```

## Layout

```
packages/core             form model, rules, validation (no GitHub or YAML knowledge)
packages/github-actions   workflow YAML to form
packages/react            form renderer
examples/                 demo script and playground
docs/                     user documentation
```

Dependencies point one way: adapters depend on `core`, never the reverse.

## Branches

This is a monorepo with one long-lived branch, `main`, which should always pass CI. There are no `develop` or per-package branches, so a change that spans packages lands in one pull request.

Branch from `main` and name the branch `type/scope-short-description`:

| Example | Use |
|---|---|
| `feat/core-mutually-exclusive` | New feature |
| `fix/github-actions-crlf` | Bug fix |
| `docs/usage-examples` | Documentation only |
| `chore/repo-ci-cache` | Tooling and maintenance |

Scopes: `core`, `github-actions`, `react`, `cli`, `repo`. If a change spans packages, use the main one.

Keep branches short-lived. Pull requests are squash-merged.

## Commits and pull request titles

Use [Conventional Commits](https://www.conventionalcommits.org) with the same scopes:

```
feat(core): add mutuallyExclusive rule
fix(github-actions): read annotations after a blank line
```

Mark breaking changes with `!`, for example `feat(core)!: rename optionsFor`.

## Pull request checklist

- `corepack pnpm test` passes
- New behavior has a test
- `SPEC.md` and `docs/usage.md` match the change

A new annotation key touches the types and checks in `core`, the key tables in `github-actions`, the renderer if it shows, tests and both documents.

## Security

Do not open a public issue for a vulnerability. Use **Report a vulnerability** on the repository's Security tab.

## License

Contributions are licensed under the [MIT License](LICENSE).
