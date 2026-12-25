import { ref } from "vue";

/**
 * Wraps an action (e.g. saving a form) so that it cannot run again while it is still running.
 * Otherwise a double click on "save" creates the record twice.
 * Pass `isRunning` as the `loading` prop of the button: it disables the button, but only after the
 * next render, so `run` ignores further calls itself.
 * After a failure the action can run again, and the error is passed on.
 */
export default function useExclusiveAction(action: () => Promise<void>) {
  const isRunning = ref(false);

  async function run() {
    if (isRunning.value) return;

    isRunning.value = true;
    try {
      await action();
    } finally {
      isRunning.value = false;
    }
  }

  return { isRunning, run };
}
