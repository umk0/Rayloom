# Releasing Rayloom

The Windows workflow supports manual builds and version tags. It archives the installer, its SHA-256 sidecar, a portable ZIP and corresponding source in CI. A maintainer can ask it to prepare a draft release for an existing version tag. Review and publish the draft only after the clean-install, upgrade, rollback, uninstall and real-device checks.

## Update contract

- Match the tag `vMAJOR.MINOR.PATCH` to the version in `package.json` and `package-lock.json`.
- Attach `Rayloom-Setup-MAJOR.MINOR.PATCH.exe` and `Rayloom-Setup-MAJOR.MINOR.PATCH.exe.sha256`. Keep both files together and publish the same bytes tested in CI.
- The stable channel offers published stable releases. A draft or a prerelease is useful for review and manual testing.
- Attach the portable package, its checksum and the corresponding source archive with licenses for published binaries.

## GitHub Pages

In repository **Settings → Pages**, choose **GitHub Actions** as the source. The Pages workflow uploads the static `site/` directory and publishes it through the `github-pages` environment. GitHub's project URL is expected to be `https://umk0.github.io/Rayloom/`. Verify the deployment URL and release links after the workflow completes.
