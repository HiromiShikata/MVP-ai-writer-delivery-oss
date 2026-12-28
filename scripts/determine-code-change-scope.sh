#!/usr/bin/env bash
set -euo pipefail

code=false
while IFS= read -r file; do
  case "$file" in
    '' | docs/* | *.md | \
    .github/workflows/umino-project.yml | \
    .github/workflows/pull-request-title-recheck.yml | \
    .github/workflows/configs/commitlint.config.cjs | \
    .github/workflows/api-created_issue_pr.yml | \
    .github/workflows/ci-failure-issue-creator.yml | \
    .github/CODEOWNERS | \
    .github/copilot-instructions.md | \
    .github/instructions/code-review.instructions.md | \
    renovate.json | .gitleaks.toml | .prettierignore | \
    scripts/reject-bare-issue-number-references.sh | \
    scripts/check-pull-request-linked-issues-runner.sh | \
    scripts/ensure-repositories-management-scripts-typescript.sh | \
    scripts/project-board-selection.sh | \
    scripts/pull-request-check-gate.sh | \
    scripts/check-dont-merge-marker.sh | \
    scripts/pull-request-commit-lint.sh | \
    scripts/pull-request-gitleaks.sh | \
    scripts/pull-request-title-check.sh | \
    scripts/pull-request-title-recheck.sh | \
    scripts/add-url-item-to-project-board.sh | \
    scripts/ci-fetch-check-run-details.sh | \
    scripts/ci-failure-default-branch-upsert-issue.sh) ;;
    *) code=true ;;
  esac
done
echo "code=$code"
