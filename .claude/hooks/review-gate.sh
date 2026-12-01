#!/usr/bin/env bash
# Pre-push / pre-submit review gate.
#
# Wired as a PreToolUse hook on the Bash tool in .claude/settings.json. It runs
# on every Bash tool call and self-filters: it gates ONLY commands that actually
# publish code / open a PR — i.e. a command segment that *starts with* one of:
#     git push | gt submit | gt stack submit | gt ss | gh pr create
# Merely mentioning those words (commit messages, echo, other git subcommands
# like `git rev-parse`) is ignored, so it never wrongly blocks an unrelated
# command. For a real publish it blocks unless /review-loop has approved the
# current HEAD by writing its SHA to <git-dir>/review-loop-pass.
#
# Exit 0 (no output) = allow. Emitting the deny JSON = block + tell the model to
# run /review-loop.

input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
[ -z "$cmd" ] && exit 0  # no command / jq missing — nothing to gate, fail open

# Split the command into segments on shell separators (; & | && ||), then check
# whether any segment is a publish/PR invocation (leading token):
#   git push | gt submit | gt stack submit | gt ss | gh pr create
if ! printf '%s\n' "$cmd" \
	| sed -E 's/[;&|]+/\n/g' \
	| grep -Eq '^[[:space:]]*(git[[:space:]]+push|gt[[:space:]]+(submit|ss|stack[[:space:]]+submit)|gh[[:space:]]+pr[[:space:]]+create)([[:space:]]|$)'; then
	exit 0  # not a publish/PR command — allow, untouched
fi

sha=$(git rev-parse HEAD 2>/dev/null)
[ -z "$sha" ] && exit 0  # not a git repo / no commit — fail open

marker="$(git rev-parse --git-dir 2>/dev/null)/review-loop-pass"
if [ -f "$marker" ] && [ "$(cat "$marker" 2>/dev/null)" = "$sha" ]; then
	exit 0  # this exact commit was reviewed — allow
fi

printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"Pre-push gate: /review-loop has not passed for HEAD %s. Run /review-loop; when it returns READY it records approval for this commit, then re-run the command."}}' "$sha"
