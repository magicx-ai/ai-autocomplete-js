---
description: Loop the Claude review on GitHub over an open PR — ask @claude to re-review the head commit, fix what it flags, push, and repeat until it says 🟢 Ready to merge on the latest commit. Clears the merge gate.
argument-hint: "[pr] [max-rounds]   (defaults: current branch's PR  5)"
---

# /github-review-loop — get the PR to 🟢 Ready to merge on GitHub

`/review-loop` clears the **push** gate with a local Sonnet reviewer. This command clears the **merge** gate: `.claude/hooks/github-review-loop.sh` blocks `gh pr merge` (including `--admin`) until the Claude review **on GitHub**, a comment by `claude[bot]`, says `Status: 🟢 Ready to merge` with a `Reviewed commit:` line naming the PR's **current head commit**. A review of an earlier commit never counts, so every push needs a fresh review, and only GitHub's reviewer can clear the gate: there is no local marker to write.

**You (this session) are the fixer.** The GitHub reviewer judges; you fix and ask again.

## Parameters

- `$1`: the PR (number, URL, or branch). Default: the current branch's PR.
- `$2`: max rounds before stopping to report to the user. Default **5**.

## Procedure

1. **Check the verdict.** Run `bash .claude/hooks/github-review-loop.sh --status [$1]`. It prints the PR, `HEAD` (the head SHA), `STATE`, the review URL with its last-updated time, and the Status line. From here on, pass the PR **number** it printed (`<n>`) to every call, so a branch switch can't retarget the loop.
   - `READY` → done, go to step 6.
   - `NOT_READY` → go to step 4.
   - `NO_REVIEW` → go to step 2.
   - `ERROR` → report the `DETAIL` to the user and stop.
   - Before going on, confirm the PR's head is what you expect: `git rev-parse HEAD` should equal `HEAD`, and `git status` should show nothing unpushed. If local work isn't pushed yet, it isn't reviewable; push it first (step 5).

2. **Ask @claude to review the head commit.** Skip this if a Claude run on the PR is already in progress (`gh run list --workflow claude.yml --limit 3` and `--workflow claude-code-review.yml` show `in_progress`); wait for it instead. Otherwise record the time first, `date -u +%Y-%m-%dT%H:%M:%SZ` (this is `<since>` for step 3), then post this comment, substituting `<sha>`, with `gh pr comment <n> --body-file <file>` (write the body to a file in the scratchpad so the backticks survive):

   ````
   @claude Re-review this PR. Review only: do not edit files, commit, or push.

   Apply the review standard in `.github/workflows/claude-code-review.yml` (the text under its `prompt:` key, starting at "AI Autocomplete React Code Review") to the whole PR diff against its base branch, not only the latest commits. Read `CLAUDE.md` first, as that standard says.

   The head commit should be `<sha>`. Run `git log -1 --format=%H` and report the commit you actually reviewed.

   End with that standard's Merge Decision section, including both of these lines:
   **Status: 🟢 Ready to merge** (or 🟡 Minor fixes needed, or 🔴 Blocking issues)
   **Reviewed commit:** `<the 40-character SHA you reviewed>`
   ````

   If a previous round's review flagged something you deliberately did not change, add a short paragraph to this comment explaining why (with `file:line`), so the reviewer can weigh it instead of flagging it again.

3. **Wait for the review.** Run `bash .claude/hooks/github-review-loop.sh --wait <n> 1500 <since>` with `run_in_background: true`; you are notified when it exits. `<since>` makes it ignore any review of the head that was already there before you asked, which matters when you re-request a review without pushing (the false-positive case below). If you skipped posting in step 2 because a run was already in progress, take `<since>` from the time that run started (`gh run list … --json createdAt`). Exit 0 = `READY` (step 6), 1 = `NOT_READY` (step 4), 2 = no review of the head after 25 minutes: check `gh run list --workflow claude.yml` for a failed or skipped run, report what you find to the user, and stop. 3 = `gh` kept failing (auth, network, bad PR): report the `DETAIL` to the user and stop.

4. **Fix what the review flagged.** Open the review URL (`gh api` on the comment, or `gh pr view <pr> --comments`) and address every 🔴 and 🟡 item. A 🟡 Minor fixes needed verdict blocks the merge just like 🔴: the gate only accepts 🟢. If an item is genuinely wrong (a false positive), don't contort the code: explain it in the next re-review comment (step 2). Follow all `CLAUDE.md` conventions (and `lessons.md`), and run `pnpm lint`, `pnpm typecheck` and `pnpm -r test`.

5. **Commit and push**, through the normal gate: the push needs `/review-loop` to approve the new `HEAD`. Then increment the round counter. If it exceeds max rounds (`$2`), stop and report the still-open items to the user. Otherwise go back to step 2: the push moved the head, so the old review no longer counts.

6. **Report.** Tell the user the PR is 🟢 Ready to merge at `<sha>` after N round(s), link the review, and list what changed across rounds. **Do not merge unless the user asked you to.** If they did, merge with `gh pr merge <pr> --squash --match-head-commit <sha>`. The gate requires `--match-head-commit`, so GitHub refuses the merge if anything lands on the PR after the review.

## Notes

- The gate fails closed: if `gh` can't load the PR or its comments, the merge is blocked. Fix the cause (auth, network); never route around it with `gh api … /merge` or `gt merge`, which the gate also blocks.
- Never write a `Status:` or `Reviewed commit:` line in your own comments. The gate only reads `claude[bot]`'s comments, so it would not count, and it would mislead a human reader.
- The first review on a PR comes from `claude-code-review.yml` when the PR opens or leaves draft. Its sticky comment is rewritten on each run of that workflow; @claude re-reviews post new comments. The gate takes whichever `claude[bot]` comment for the head commit was updated most recently.
