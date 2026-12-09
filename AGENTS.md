# Working in this repo

Rules for anyone changing this repo, human or AI agent. Most coding agents read `AGENTS.md` directly.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
type(optional-scope): short summary in the imperative

Optional body: what changed and why, wrapped at about 72 characters.
```

- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `perf`, `build`, `style`, `revert`.
- Subject at most 72 characters, no trailing period.
- **No AI credit or tool branding.** That means no `Co-Authored-By:` lines for an AI, no "Generated with ..." footers, and no links to an AI tool. The same goes for pull request descriptions. Human co-authors are fine.
- No emoji.

`scripts/check-commit-msg.sh` enforces these rules. It runs as the git `commit-msg` hook, and CI runs it on every push. `pnpm install` turns the hooks on (`core.hooksPath = .githooks`).

## Before pushing

- `pnpm check-types` and `pnpm test` must pass. The `pre-push` hook runs both, and so does CI (`.github/workflows/ci.yml`).
- Do not bypass hooks with `--no-verify`.
- Never commit `.env` or any token or key.

## Code

- TypeScript and Node 22. Validate input with Zod at boundaries.
- Write tests first. Tests live in `tests/`.
- Every tool answer ends with the unofficial-source disclaimer (`src/tools/format.ts`). Never use Auckland Transport's logo. See `docs/directory-checklist.md` for the AT terms decisions.
