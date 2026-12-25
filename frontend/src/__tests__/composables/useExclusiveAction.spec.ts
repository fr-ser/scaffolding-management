import { expect, test, vi } from "vitest";

import useExclusiveAction from "@/composables/useExclusiveAction";

test("ignores calls while the action is running and allows them afterwards", async () => {
  let finish = () => {};
  const action = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  const { isRunning, run } = useExclusiveAction(action);

  const firstRun = run();
  await run();
  expect(action).toHaveBeenCalledTimes(1);
  expect(isRunning.value).toBe(true);

  finish();
  await firstRun;
  expect(isRunning.value).toBe(false);

  void run();
  expect(action).toHaveBeenCalledTimes(2);
});

test("passes an error on and can run again after it", async () => {
  const error = new Error("network error");
  const action = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(undefined);
  const { isRunning, run } = useExclusiveAction(action);

  await expect(run()).rejects.toBe(error);
  expect(isRunning.value).toBe(false);

  await run();
  expect(action).toHaveBeenCalledTimes(2);
});
