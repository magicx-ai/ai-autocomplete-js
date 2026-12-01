---
name: graphite
description: Use when working with Graphite stacked PRs, creating branches, modifying commits, restacking, or submitting PRs. Use when user mentions stacked PRs, gt commands, or Graphite workflow.
tools: Read, Bash
---

# Graphite Stacked PR Workflow

## Creating a New Stack

1. **Start from trunk** (usually `main`):
   ```
   gt checkout main
   ```

2. **Create the first branch** with all staged+unstaged changes:
   ```
   gt create -a -m "feat: first PR title"
   ```
   This creates a new branch stacked on `main`, stages all changes, and commits.

3. **Do your work** — edit files, add code, etc.

4. **Create the next stacked branch**:
   ```
   gt create -a -m "feat: second PR title"
   ```
   This creates a new branch stacked on the previous one with all current changes.

5. **Repeat** for each PR in the stack.

## Modifying an Existing Branch

To amend changes to a branch that already exists:

1. **Switch to the correct branch**:
   ```
   gt checkout <branch-name>
   ```

2. **Make your changes** to the files.

3. **Amend the branch** (stages all changes automatically):
   ```
   gt modify -a
   ```
   This amends the commit and **automatically restacks all downstream branches**.

**Important:**
- No need for `git add` — `gt modify -a` stages everything.
- No need for `-m` flag — it keeps the existing commit message.
- No need to manually restack — `gt modify` does it automatically.

## Navigation

| Command | Description |
|---------|-------------|
| `gt checkout <branch>` | Switch to a specific branch |
| `gt branch up` / `gt bu` | Move to child branch |
| `gt branch down` / `gt bd` | Move to parent branch |
| `gt branch top` / `gt bt` | Move to tip of stack |
| `gt branch bottom` / `gt bb` | Move to bottom of stack |
| `gt log` | View the stack |

## Submitting PRs

Push all branches in the stack and create/update PRs:
```
gt submit --stack
```

Or submit just the current branch:
```
gt submit
```

## Key Rules

- **Never use raw git commands** (`git add`, `git commit`, `git rebase`) — use `gt` equivalents.
- **Always checkout the correct branch** before making changes with `gt modify -a`.
- `gt modify -a` restacks everything above — no manual restack needed.
- `gt create -a -m "title"` both creates the branch AND commits all changes.
- After `gt modify`, verify with `pnpm typecheck && pnpm test` from the top branch.
