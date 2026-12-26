import { useConfirm } from "primevue/useconfirm";

import { i18n } from "@/i18n";

const OUTLINED_RED_CLASS =
  "bg-transparent border text-red-500 border border-red-500 hover:bg-red-300/10";

interface ConfirmationOptions {
  header?: string;
  acceptLabel?: string;
  rejectLabel?: string;
  /** Accepting loses data: rejecting is highlighted and focused instead. */
  isDestructive?: boolean;
}

export default function useConfirmations() {
  const confirm = useConfirm();
  const { t } = i18n.global;

  return {
    async showConfirmation(message: string, options: ConfirmationOptions = {}) {
      return new Promise<boolean>((resolve) => {
        confirm.require({
          message,
          header: options.header ?? t("confirmation.header"),
          rejectLabel: options.rejectLabel ?? t("confirmation.reject"),
          rejectClass: options.isDestructive ? undefined : OUTLINED_RED_CLASS,
          acceptLabel: options.acceptLabel ?? t("confirmation.accept"),
          acceptClass: options.isDestructive ? OUTLINED_RED_CLASS : undefined,
          defaultFocus: options.isDestructive ? "reject" : "accept",
          accept: () => resolve(true),
          reject: () => resolve(false),
          // closed with the X or the Escape key, which calls neither of the above
          onHide: () => resolve(false),
        });
      });
    },
  };
}
