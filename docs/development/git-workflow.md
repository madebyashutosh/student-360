# Git Workflow

**Branches:** `feat/<description>`, `fix/<description>`, `refactor/<description>`, `chore/<description>`, `docs/<description>`.

**Commits** (imperative, lowercase type prefix):

```
feat: add student management
fix: correct attendance calculation
refactor: simplify verification service
chore: configure project tooling
docs: document database architecture
```

No AI co-author trailers or attribution. One logical change per commit; migrations ship in the same commit/PR as the schema change.

PRs use `.github/pull_request_template.md`; CI runs typecheck, lint, tests, build. AI agents never commit or push unless explicitly told to.
