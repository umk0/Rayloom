# Source control

[umk0/Rayloom](https://github.com/umk0/Rayloom) contains the Electron and React app, the Rayloom fork of the OpenRGB core, seven built-in plugins, an SDK, tests and build scripts. The public monorepo starts from a source snapshot. It retains upstream license notices and source references in [the lock file](sources.lock.json).

## Repository layout

| Directory | Purpose |
| --- | --- |
| `src/` | Editor UI, including the Mantine renderer |
| `desktop/` | Electron entry points, the lighting agent and update service |
| `core/`, `plugins/` | Native RGB core, device support and built-in extensions |
| `shared/`, `sdk/` | Shared contracts and extension examples |
| `scripts/`, `tests/` | Build and verification entry points |
| `site/` | GitHub Pages project site |

The corresponding source exporter lists the source directories explicitly and omits local profiles, tooling, build artifacts and local Git metadata. Run `node scripts/export-public-source.mjs --dry-run` to validate it. Run the exporter without `--dry-run` to create the source tree used for the release archive.

When updating native dependencies, record the upstream commit, tag and asset hashes in the lock file and keep the corresponding notices. The snapshot date sets the default native resource build timestamp. Run `npm run test:native-metadata` after building the Windows package to compare the bundled plugin metadata with the lock.
