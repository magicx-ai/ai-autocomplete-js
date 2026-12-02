import { getConfig } from "@testing-library/react";

/**
 * Waits until `check` stops throwing. It runs `check` again after each DOM change.
 * It has no time limit of its own: the test timeout is the only limit.
 * `waitFor` stops after one second of wall-clock time, and a busy machine uses all of it.
 */
export function untilDom(check: () => void, root: Node = document.body): Promise<void> {
  const passes = () => {
    try {
      check();
      return true;
    } catch {
      return false;
    }
  };
  return getConfig().asyncWrapper(
    () =>
      new Promise<void>((resolve) => {
        if (passes()) {
          resolve();
          return;
        }
        const observer = new MutationObserver(() => {
          if (!passes()) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(root, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        });
      }),
  );
}
