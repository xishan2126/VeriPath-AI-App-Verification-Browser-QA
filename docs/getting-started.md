# Getting Started

## 1. Install and Build

```bash
pnpm install
pnpm --filter @veripath/runner exec playwright install chromium
pnpm build
```

## 2. Initialize a Project

```bash
node apps/cli/dist/bin.js init
```

This creates `veripath.config.yml` and adds `.veripath/` and `*.storage-state.json` to `.gitignore`. Existing configs are never overwritten unless `--force` is passed.

## 3. Check Environment Readiness

```bash
node apps/cli/dist/bin.js doctor
```

## 4. Run Discovery (Optional, Read-Only)

```bash
node apps/cli/dist/bin.js discover
```

## 5. Run Verification

Start your web app locally (or pass `--allow-server-command` when `project.localServer` is configured and reviewed), then run:

```bash
node apps/cli/dist/bin.js run --url http://127.0.0.1:3000
```

## 6. Inspect Reports & Verify Evidence Integrity

```bash
node apps/cli/dist/bin.js report --latest --format text
node apps/cli/dist/bin.js report --latest --format markdown
```
