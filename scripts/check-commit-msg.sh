#!/usr/bin/env bash
# Checks one commit message file against the repo's commit rules (see AGENTS.md):
#   - Conventional Commits subject: type(scope)!: summary, at most 72 characters, no trailing period
#   - no AI credit or tool-branding lines (Co-Authored-By an AI, "Generated with ...", etc.)
#   - no emoji anywhere
# Used as the git commit-msg hook and by CI. Exit 1 with a reason when a rule is broken.
set -euo pipefail

file="${1:?usage: check-commit-msg.sh MESSAGE_FILE}"

# Drop git's comment lines and everything below the scissors line (commit -v).
msg="$(sed -e '/^# ------------------------ >8 ------------------------$/,$d' -e '/^#/d' "$file")"
subject="$(printf '%s\n' "$msg" | sed -n '/[^[:space:]]/{p;q;}')"

fail() {
  echo "commit message rejected: $1" >&2
  echo "  subject: $subject" >&2
  exit 1
}

[ -n "$subject" ] || fail "empty message"

# Git-generated subjects for merges, reverts and autosquash are allowed as-is.
case "$subject" in
  "Merge "* | "Revert \""* | "fixup! "* | "squash! "* | "amend! "*) exit 0 ;;
esac

types='feat|fix|docs|refactor|test|chore|ci|perf|build|style|revert'
if ! printf '%s' "$subject" | grep -Eq "^($types)(\([a-z0-9._/-]+\))?!?: [^ ].*$"; then
  fail "subject must look like 'feat: add x' or 'fix(scope): y' (types: ${types//|/, })"
fi
[ "${#subject}" -le 72 ] || fail "subject is ${#subject} characters; keep it to 72"
case "$subject" in *.) fail "subject must not end with a period" ;; esac

# AI credit and tool-branding lines. Human Co-Authored-By trailers stay allowed.
if printf '%s\n' "$msg" | grep -Eiq \
  -e '^co-authored-by:.*(claude|anthropic|openai|chatgpt|gpt-|copilot|cursor|gemini|codex|devin|grok|\bai\b|bot@|noreply@anthropic)' \
  -e 'generated (with|by) .*(claude|ai|copilot|chatgpt|cursor|gemini|codex)' \
  -e '\b(claude code|claude\.(ai|com)/code)\b' \
  -e '^(assisted|written|authored)-by:.*(claude|ai|gpt|copilot|cursor|gemini)'; then
  fail "remove AI credit or tool-branding lines (Co-Authored-By an AI, 'Generated with ...')"
fi

# Emoji: pictographs, symbols, dingbats, flags, variation selector, zero-width joiner.
if printf '%s\n' "$msg" | perl -CSD -ne 'exit 1 if /[\x{1F000}-\x{1FAFF}\x{2600}-\x{27BF}\x{2B00}-\x{2BFF}\x{1F1E6}-\x{1F1FF}\x{FE0F}\x{200D}]/' ; then
  :
else
  fail "remove emoji from the message"
fi

exit 0
