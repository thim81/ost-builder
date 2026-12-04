# Releasing

This monorepo has three workspaces:

| Workspace         | Package               | Published to npm                 | Release script           |
|-------------------|-----------------------|----------------------------------|--------------------------|
| `packages/cli`    | `ost-builder`         | yes (the CLI, `npx ost-builder`) | `npm run release:cli`    |
| `packages/shared` | `@ost-builder/shared` | yes (public)                     | `npm run release:shared` |
| `packages/app`    | `@ost-builder/app`    | no (private, the web app)        | n/a                      |

Release tags (`v1.2.2`, ...) follow the **CLI** version. The app version in
`packages/app/package.json` is not bumped as part of a release.

## 1. Pre-flight

Be on `main`, up to date with `origin`, with a clean working tree (`np` refuses
to run otherwise), and logged in to npm (`npm whoami`).

```sh
git switch main && git pull
git status
npm ci
```

Then make sure everything is green:

```sh
npm run lint
npx tsc --noEmit -p packages/app/tsconfig.app.json
npm test
npm run build
npm run build:cli
npm audit
```

## 2. Release `@ost-builder/shared` (only if it changed)

Skip this if nothing in `packages/shared` changed since its last release.

```sh
npm run release:shared
```

This builds and runs `npm publish --access public`. Bump the version in
`packages/shared/package.json` first. If the CLI needs the new version, update
the `@ost-builder/shared` range in `packages/cli/package.json` (and the app's
`package.json` if it should use it) and run `npm install` to refresh the
lockfile. Commit that change before releasing the CLI.

## 3. Release the CLI (`ost-builder`)

```sh
npm run release:cli
```

From the repo root this does the following:

1. Builds `@ost-builder/shared` and the CLI.
2. Runs the CLI `release` script, which first runs `prepare`. That builds the CLI
   and copies the root `README.md` into `packages/cli/README.md`, because the
   published package ships the README.
3. Runs `npx np --branch main`. `np` prompts for the new version (patch, minor
   or major), runs the checks, bumps `packages/cli/package.json` and the
   lockfile, publishes to npm, creates the `vX.Y.Z` git tag and pushes the
   commit and tag.

The release commits in history (`release 1.2.2`) only touch
`packages/cli/package.json` and `package-lock.json`.

## 4. Verify

```sh
npm view ost-builder version        # shows the new version
npx ost-builder@latest --help       # the published CLI starts
git tag --list | tail -3            # tag exists locally
git ls-remote --tags origin | tail -3   # and on the remote
```

## 5. Web app

`wrangler.toml` configures Cloudflare Pages (`pages_build_output_dir = "./dist"`,
KV and D1 bindings), and the API lives in `packages/app/functions`. Pushing to `main`
triggers a Cloudflare Pages build, and note the answer here. If it does not, build
with `npm run build` and deploy `dist/` with `wrangler pages deploy`.

## Notes

- Never use `--legacy-peer-deps` when installing or updating dependencies. Fix
  peer conflicts properly instead.
- If `np` fails after publishing (for example a push error), do not publish
  again. Check `npm view ost-builder version`, then push the commit and tag by
  hand.
