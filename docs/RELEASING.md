# Releasing Rayloom

GitHub Actions builds and verifies Rayloom release packages. Run **Rayloom release packages** from the Actions tab to test a branch. The Windows x64 installer, portable ZIP, corresponding source and experimental Linux x64 and ARM64 packages are available from the run for 30 days.

Push a version tag to build the same packages and attach them to a draft under GitHub Releases. The collected files are checked against their SHA-256 sidecars. Review the draft, test installation, upgrade, rollback, uninstall and real devices, then publish it from GitHub. Published releases keep their downloads beyond the Actions artifact expiration date.

## Update contract

- Match the tag `vMAJOR.MINOR.PATCH` to the version in `package.json` and `package-lock.json`.
- Ship the installer and its SHA-256 sidecar together. Publish the exact files tested in CI.
- The stable channel offers published stable releases. Use a draft or prerelease for review and manual testing.
- Keep the portable package, checksum and corresponding source archive with licenses for published binaries.

## GitHub Pages

In repository **Settings → Pages**, choose **GitHub Actions** as the source. The Pages workflow uploads the static `site/` directory and publishes it through the `github-pages` environment. GitHub's project URL is expected to be `https://umk0.github.io/Rayloom/`. Verify the deployment URL and release links after the workflow completes.
