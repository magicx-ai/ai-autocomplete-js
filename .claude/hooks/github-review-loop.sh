#!/usr/bin/env bash
# Pre-merge GitHub review gate (the merge-stage counterpart to review-gate.sh).
#
# Wired as a PreToolUse hook on the Bash tool in .claude/settings.json. It runs
# on every Bash tool call and self-filters like the other gates: it acts ONLY on
# a command segment that *starts with* one of
#     gh pr merge | gh api …/pulls/<n>/merge | gt merge
# and blocks it unless the Claude review on GitHub says the PR's CURRENT head
# commit is ready. "The Claude review" is a comment by claude[bot] — posted by
# claude-code-review.yml, or by claude.yml answering an @claude re-review — whose
# `Reviewed commit:` line names the head SHA and whose Status line reads
# `🟢 Ready to merge`. A review of an earlier commit does not count, so any push
# after the review needs a fresh one; /github-review-loop requests it.
#
# Unlike the commit and push gates there is no local marker: the verdict is read
# from GitHub at merge time, so only the GitHub reviewer can clear it. And once a
# command is known to be a merge, the gate fails CLOSED — gh missing, an API
# error, or an unresolvable PR blocks rather than waves the merge through.
#
# A ready merge must also pass `--match-head-commit <head SHA>`, so GitHub itself
# refuses the merge if a push lands between this check and the merge (or before
# an `--auto` merge fires).
#
# Also runnable directly, for /github-review-loop:
#     github-review-loop.sh --status [<pr>]
#         print the verdict; exit 0 iff READY
#     github-review-loop.sh --wait <pr> [<secs>] [<since>]
#         poll (30s) until the head commit has a review updated after <since> (an
#         ISO-8601 UTC time, e.g. taken just before requesting the re-review; omit
#         it to accept any review). <pr> is required — pass "" for the current
#         branch's PR. Exit 0 READY, 1 not ready, 2 timed out (default 1500s),
#         3 gh failing on 3 polls in a row.
#
# Exit 0 (no output) = allow. Emitting the deny JSON = block + tell the model to
# run /github-review-loop.

REVIEWER='claude[bot]'

# gh's stderr goes to a file, not into the captured JSON — an upgrade notice or
# warning on a successful call would otherwise break the jq parse.
ERRF=$(mktemp)
trap 'rm -f "$ERRF"' EXIT

# verdict <pr> [<repo>] — loads the PR and its latest review of the head commit.
# Sets STATE (READY | NOT_READY | NO_REVIEW | ERROR), PR_NUM, PR_URL, HEAD_SHA,
# REVIEW_URL, REVIEW_AT (the review comment's updated_at) and DETAIL. An empty
# <pr> means the current branch's PR.
verdict() {
	local pr=$1 repo=$2 view slug comments review
	STATE=ERROR PR_NUM='' PR_URL='' HEAD_SHA='' REVIEW_URL='' REVIEW_AT='' DETAIL=''
	local -a target=()
	[ -n "$pr" ] && target+=("$pr")
	[ -n "$repo" ] && target+=(--repo "$repo")

	if ! view=$(gh pr view "${target[@]}" --json number,url,headRefOid 2>"$ERRF"); then
		DETAIL="gh could not load the PR (${pr:-current branch}): $(head -1 "$ERRF")"
		return
	fi
	PR_NUM=$(jq -r .number <<<"$view")
	PR_URL=$(jq -r .url <<<"$view")
	HEAD_SHA=$(jq -r .headRefOid <<<"$view")
	# https://github.com/<owner>/<repo>/pull/<n> → <owner>/<repo>
	slug=$(sed -E 's#^https://[^/]+/([^/]+/[^/]+)/pull/.*#\1#' <<<"$PR_URL")

	if ! comments=$(gh api --paginate "repos/$slug/issues/$PR_NUM/comments" \
		--jq ".[] | select(.user.login == \"$REVIEWER\") | {updated_at, html_url, body}" 2>"$ERRF"); then
		DETAIL="gh could not list the PR's comments: $(head -1 "$ERRF")"
		return
	fi

	# The latest-updated claude[bot] comment whose Reviewed commit names the head
	# (a 7+ char prefix is accepted — the model sometimes shortens it). Its last
	# Status line is the verdict; one that names a non-ready outcome is not ready,
	# even if it also mentions "Ready to merge".
	if ! review=$(jq -s --arg head "$HEAD_SHA" '
		map(. + {sha: ((.body | capture("Reviewed commit:[^0-9a-f\n]*(?<s>\\b[0-9a-f]{7,40}\\b)") | .s) // null)})
		| map(select(.sha as $s | $s != null and ($head | startswith($s))))
		| sort_by(.updated_at) | last
		| if . == null then empty else
			{url: .html_url, at: .updated_at,
			 status: ([.body | split("\n")[] | select(test("^[*\\s]*Status:"))] | last // "")}
		  end' <<<"$comments" 2>"$ERRF"); then
		DETAIL="could not parse the PR's comments: $(head -1 "$ERRF")"
		return
	fi

	if [ -z "$review" ]; then
		STATE=NO_REVIEW
		DETAIL="no claude[bot] review names the head commit"
		return
	fi
	REVIEW_URL=$(jq -r .url <<<"$review")
	REVIEW_AT=$(jq -r .at <<<"$review")
	DETAIL=$(jq -r '.status | gsub("\\*"; "") | ltrimstr(" ")' <<<"$review")
	if grep -q 'Ready to merge' <<<"$DETAIL" && ! grep -Eq 'Minor fixes|Blocking' <<<"$DETAIL"; then
		STATE=READY
	else
		STATE=NOT_READY
		[ -z "$DETAIL" ] && DETAIL="the review has no Status line"
	fi
}

print_verdict() {
	printf 'PR: #%s %s\nHEAD: %s\nSTATE: %s\nREVIEW: %s %s\nDETAIL: %s\n' \
		"$PR_NUM" "$PR_URL" "$HEAD_SHA" "$STATE" "${REVIEW_URL:-none}" "$REVIEW_AT" "$DETAIL"
}

case "${1:-}" in
--status)
	verdict "${2:-}"
	print_verdict
	[ "$STATE" = READY ]
	exit
	;;
--wait)
	deadline=$(($(date +%s) + ${3:-1500}))
	since=${4:-}
	errors=0
	while :; do
		verdict "${2:-}"
		# A review not updated after <since> is the one already seen before the
		# re-review was requested: keep waiting for the fresh one. (Same-format
		# ISO-8601 UTC strings compare correctly as strings.)
		if [ -n "$since" ] && [[ $STATE == READY || $STATE == NOT_READY ]] && ! [[ $REVIEW_AT > $since ]]; then
			STATE=NO_REVIEW
		fi
		case "$STATE" in
		READY) print_verdict; exit 0 ;;
		NOT_READY) print_verdict; exit 1 ;;
		# A blip is retried; a persistent failure (auth, a bad PR) is reported
		# rather than waited out and mislabelled as a timeout.
		ERROR)
			errors=$((errors + 1))
			echo "gh error ($errors/3): $DETAIL" >&2
			[ "$errors" -ge 3 ] && { print_verdict; exit 3; }
			;;
		*) errors=0 ;; # any successful poll resets the run, so the 3 must be consecutive
		esac
		if [ "$(date +%s)" -ge "$deadline" ]; then
			print_verdict
			echo "Timed out waiting for a Claude review of the head commit."
			exit 2
		fi
		sleep 30
	done
	;;
esac

# ── Hook mode ────────────────────────────────────────────────────────────────

input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty' 2>/dev/null)
[ -z "$cmd" ] && exit 0 # no command / jq missing — nothing to gate, fail open

# Split on shell separators (; & | && ||) and keep every merge segment. Each is
# checked on its own: `… --disable-auto; <merge> --squash` must not let the
# second, real merge ride through on the first one's exemption.
segments=$(printf '%s\n' "$cmd" \
	| sed -E 's/[;&|]+/\n/g' \
	| grep -E '^[[:space:]]*(gh[[:space:]]+pr[[:space:]]+merge|gt[[:space:]]+merge|gh[[:space:]]+api[[:space:]].*pulls/[0-9]+/merge)([[:space:]]|$)')
[ -z "$segments" ] && exit 0 # not a merge — allow, untouched

deny() {
	jq -nc --arg r "Merge gate: $1" \
		'{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $r}}'
	exit 0
}

# check_segment <segment> — returns if this merge segment may run, denies (and
# exits) if not.
check_segment() {
	local segment=$1 parsed pr repo match

	# gt merge lands the whole stack, so there is no single PR to check.
	grep -Eq '^[[:space:]]*gt[[:space:]]+merge' <<<"$segment" \
		&& deny "gt merge lands the whole stack and can't be gated per PR. Merge each PR with \`gh pr merge <n> --match-head-commit <head SHA>\` once /github-review-loop reports it ready."
	# The REST merge is a PUT; a GET on the same path only asks whether it's merged.
	if grep -Eq '^[[:space:]]*gh[[:space:]]+api' <<<"$segment"; then
		grep -Eiq '(-X|--method)[[:space:]=]*PUT' <<<"$segment" || return 0
		deny "merging through \`gh api\` bypasses the review check. Run /github-review-loop, then merge with \`gh pr merge <n> --match-head-commit <head SHA>\`."
	fi

	# --disable-auto only turns auto-merge OFF; it never merges anything.
	grep -Eq '(^|[[:space:]])--disable-auto([[:space:]]|$)' <<<"$segment" && return 0

	command -v gh >/dev/null || deny "gh is not installed, so the Claude review on GitHub can't be verified."

	# Pull the PR selector, --repo and --match-head-commit out of the gh pr merge
	# arguments. shlex handles quoted --subject/--body values, which a whitespace
	# split would mistake for the PR argument.
	parsed=$(python3 - "$segment" <<'EOF'
import shlex, sys
try:
    tokens = shlex.split(sys.argv[1])
except ValueError:
    tokens = sys.argv[1].split()
args = tokens[3:]  # after "gh pr merge"
value_flags = {"-t", "--subject", "-b", "--body", "-F", "--body-file",
               "-A", "--author-email", "--match-head-commit", "-R", "--repo"}
found = {"pr": "", "repo": "", "match": ""}
i = 0
while i < len(args):
    a = args[i]
    name, eq, val = a.partition("=")
    if a.startswith("-R") and len(a) > 2 and not eq:
        found["repo"] = a[2:]  # attached short form: -Rowner/repo
    elif a.startswith("-") and name in value_flags:
        if not eq:
            i += 1
            val = args[i] if i < len(args) else ""
        if name in ("-R", "--repo"):
            found["repo"] = val
        elif name == "--match-head-commit":
            found["match"] = val
    elif not a.startswith("-") and not found["pr"]:
        found["pr"] = a
    i += 1
print("\x1f".join([found["pr"], found["repo"], found["match"]]))
EOF
	) || deny "could not parse the gh pr merge arguments (python3 is required)."
	IFS=$'\x1f' read -r pr repo match <<<"$parsed"

	verdict "$pr" "$repo"
	case "$STATE" in
	ERROR)
		deny "could not verify the Claude review on GitHub: $DETAIL"
		;;
	NO_REVIEW)
		deny "no Claude review on GitHub covers PR #$PR_NUM's head commit $HEAD_SHA. Run /github-review-loop: it asks @claude for a re-review and fixes issues until the review says Ready to merge."
		;;
	NOT_READY)
		deny "the latest Claude review of PR #$PR_NUM's head $HEAD_SHA says \"$DETAIL\" ($REVIEW_URL). Run /github-review-loop to fix the issues and get a re-review."
		;;
	esac

	# READY — but only for HEAD_SHA. Pin the merge to it so a later push can't ride in.
	[ "$match" = "$HEAD_SHA" ] \
		|| deny "the Claude review says PR #$PR_NUM is ready at $HEAD_SHA. Re-run the merge with \`--match-head-commit $HEAD_SHA\` so GitHub refuses it if the head moves."
}

while IFS= read -r segment; do
	check_segment "$segment"
done <<<"$segments"
exit 0
