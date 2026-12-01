# Contributing to Rayloom

Bug reports, hardware testing, translations, documentation and pull requests are welcome. Use English when you can. A clear Russian report is welcome.

## Report a problem

Search [existing issues](https://github.com/umk0/Rayloom/issues) first, then use a [report form](https://github.com/umk0/Rayloom/issues/new/choose). Include the Rayloom version, OS build and architecture, steps to reproduce, expected and actual behavior, and whether it also happens in Virtual Studio. For hardware, add the exact model and USB VID/PID if known. Share the relevant log excerpt after removing account names, device serials, keys and tokens. Use the private channel in [SECURITY.md](SECURITY.md) for security reports.

## Send a pull request

1. Fork the repository and create a branch from `main`.
2. Keep the change focused. For a new device, native dependency, platform or public API, open an issue first so the proposed approach can be reviewed.
3. Use `npm ci`, `npm test` and `npm run build` for JavaScript and UI changes. Add a regression test for behavior that would otherwise be missed.
4. Open a PR with the reason for the change, test results, and physical hardware or OS coverage, when applicable. Include a screenshot for visible changes.

CI verifies source and can produce artifacts. Maintainers handle release tags and publication. Keep private profiles, generated binaries, local paths and credentials out of the PR.

## Set up the project

Node.js 24.15.0 is used by CI. Install dependencies with `npm ci`. Start the editor after building the renderer and native runtime. Use Virtual Studio or a temporary profile for hardware-independent testing.

- **Windows x64** requires Visual Studio 2022 with C++ x64, C++ CMake tools and a Windows SDK, plus NSIS 3 and 7-Zip. From a short ASCII checkout path, run `.\scripts\build-windows-release.ps1`. The script uses the pinned [dependency lock](docs/sources.lock.json) and creates a portable package, an installer and verification receipts.
- **Linux** uses the experimental script `bash scripts/build-linux.sh` on Ubuntu 24.04. Install the dependencies listed in the [platform matrix](docs/PLATFORMS.md) and start the editor with `RAYLOOM_MODE=virtual npm start`. CI uses Xvfb for native smoke tests.
- See [localization](docs/LOCALIZATION.md) before translating messages. See [releases](docs/RELEASING.md) for the installer and update contract.

Please follow the [code of conduct](CODE_OF_CONDUCT.md) and retain license notices when contributing upstream or third-party code.
