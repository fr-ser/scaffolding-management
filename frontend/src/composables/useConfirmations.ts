import { useConfirm } from "primevue/useconfirm";

import { i18n } from "@/i18n";

export default function useConfirmations() {
  const confirm = useConfirm();
  const { t } = i18n.global;

  return {
    async showConfirmation(message: string) {
      return new Promise<boolean>((resolve) => {
        confirm.require({
          message,
          header: t("confirmation.header"),
          rejectLabel: t("confirmation.reject"),
          rejectClass:
            "bg-transparent border text-red-500 border border-red-500 hover:bg-red-300/10",
          acceptLabel: t("confirmation.accept"),
          accept: () => resolve(true),
          reject: () => resolve(false),
          // closed with the X or the Escape key, which calls neither of the above
          onHide: () => resolve(false),
        });
      });
    },
  };
}
