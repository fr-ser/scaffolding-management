import useNotifications from "@/composables/useNotifications";
import type { ClientCreate, ClientUpdate } from "@/global/types/dataEditTypes";
import { trimStringsAndReplaceEmptyWithNull } from "@/helpers/utils";
import { i18n } from "@/i18n";

export function useClientValidation() {
  const notifications = useNotifications();
  const { t } = i18n.global;

  return {
    validateAndCleanPayload(data: ClientCreate | ClientUpdate) {
      const cleaned = trimStringsAndReplaceEmptyWithNull(data);

      if (!cleaned.first_name && !cleaned.last_name && !cleaned.company_name) {
        notifications.showNotification(t("clients.nameRequired"), "error");
        return null;
      }

      const country = cleaned.country || "DE";
      const reverse_vat = Boolean(cleaned.reverse_vat);
      if (reverse_vat && !cleaned.vat_id?.trim()) {
        notifications.showNotification(t("clients.reverseChargeVatIdRequired"), "error");
        return null;
      }

      return {
        ...cleaned,
        country,
        reverse_vat,
      };
    },
  };
}
