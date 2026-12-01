# Public repository safety and release checklist

This is a maintainer checklist, **not evidence that the repository and its
history have passed a full publication audit**. Keep unchecked work visible.
Local desktop changes are developed in feature PRs; visitors see new documentation
on the default branch only after it is reviewed and merged.

## Documentation and contribution basics

- [x] README distinguishes the desktop and hosted editions and supported imports.
- [x] Desktop setup, file map, data migration and recovery documentation.
- [x] MIT LICENSE, CONTRIBUTING, ROADMAP and SECURITY documents.
- [x] Bug/feature issue templates and a pull request template.
- [x] Current-file secret scanning and private-file checks in CI.
- [x] Synthetic import fixtures; local Finder and graph cache files excluded.
- [ ] Review and merge the desktop PR into the intended default branch.
- [ ] Confirm links and setup commands work from a fresh clone of that branch.

## Review what will become visible

- [ ] Review the current files **and reachable Git history/branches/tags** for
  private credentials and signing material. If secrets are found, rotate or
  revoke them and plan history cleanup before changing visibility.
- [ ] Review real workout data, screenshots, test logs, local paths, personal
  identifiers, session notes and generated graph outputs for intended exposure.
- [ ] Review existing issues, pull requests, Actions logs and downloadable
  artifacts for private data. GitHub says Actions history/logs become visible
  when a repository becomes public.
- [ ] Confirm redistribution rights and attribution for code, images, logos,
  reference datasets and dependencies. A root MIT file does not independently
  grant rights to third-party material.

The quick file inventory performed while adding these docs is not a complete
secret scan or a review of past commits. `.gitignore` protects future additions;
it does not remove data already stored in Git.

## Repository settings and contributor access

- [ ] Confirm `main` is the desired default branch and its contents are ready.
- [ ] Configure review/check requirements that fit the project, and recheck the
  protection/ruleset behavior after the visibility change.
- [ ] Enable GitHub private vulnerability reporting when available for the
  public repository, then verify the reporting route in SECURITY.md.
- [ ] Review workflow permissions and fork-PR handling. Do not give untrusted
  contributor workflows production, deployment or signing secrets.
- [ ] Set a useful repository description/topics and create a few small starter
  issues. Do not promise contributor access to production systems.

## Installer release

- [ ] Confirm Mac and Windows workflow results; test installations, restart,
  backup recovery and upgrades on clean machines.
- [ ] Explain unsigned-download warnings and test OS-protected credentials across
  replacement. Publisher signing/notarization is optional future work; any keys
  must stay outside Git. See [free desktop updates](desktop-updates.md).
- [ ] Publish reviewed installers, checksums and version-specific release notes
  as a GitHub Release, and add that download link to the README.
- [ ] Make preview limitations clear. Automatic installation, live provider validation,
  email and cross-device sync remain future work. Optional AI requires a user
  provider key and internet; test protected key storage with actual release builds.

No GitHub Release existed when this checklist was added. Locally built
installers and CI artifacts are not the same as a published release page.
Making the repository public does not itself publish those local files.

GitHub references: [repository visibility](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility),
[private vulnerability reporting](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository),
[sensitive-data removal](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository).
