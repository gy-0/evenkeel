# Run browser tests in parallel worktrees

From each worktree’s `frontend` directory, build its own bundle and choose a free pair of adjacent loopback ports:

```sh
npm run build && PW_BASE_PORT=18820 npx playwright test --trace off
```

Run the same command simultaneously in another worktree with `PW_BASE_PORT=18822`. The first lane owns ports 18820 and 18821; the second owns 18822 and 18823. Leave the variable unset for the usual 8765 and 8766. Use decimal integers from 1024 to 65534. A busy port is an error: the runner won’t reuse another checkout’s server.

Playwright starts the full-history app at the base port and the 35-day demo at the next port. Each serves its own checkout’s built frontend with a fresh, independent temporary SQLite file and no live AI, Plaid or billing credentials. Use a relative URL with Playwright’s page or request fixture; use the thin URL from the test-servers helper for the short-history fixture. Test output stays in the worktree. For a quick lane check, replace `playwright test --trace off` with `playwright test test-lanes.spec.ts --trace off`.
