import useNotifications from "@/composables/useNotifications";
import { ArticleKind } from "@/global/types/appTypes";
import type { Article } from "@/global/types/entities";
import { isItemUnit } from "@/global/units";
import { trimStringsAndReplaceEmptyWithNull } from "@/helpers/utils";

export function useArticleValidation() {
  const notifications = useNotifications();

  return {
    validateAndCleanPayload(data: Article): Article | null {
      const cleaned = trimStringsAndReplaceEmptyWithNull(data);

      if (
        cleaned.kind === ArticleKind.heading &&
        (Boolean(cleaned.unit) || Boolean(cleaned.price))
      ) {
        notifications.showNotification("Ein Hinweis kann keinen Preis oder Einheit haben", "error");
        return null;
      }

      if (cleaned.kind === ArticleKind.item && (!cleaned.unit || !isItemUnit(cleaned.unit))) {
        notifications.showNotification("Ein Artikel braucht eine Einheit aus der Liste", "error");
        return null;
      }

      if (!cleaned.title) {
        notifications.showNotification("Ein Titel ist nötig", "error");
        return null;
      }

      if (!cleaned.description) {
        notifications.showNotification("Eine Beschreibung ist nötig", "error");
        return null;
      }

      return cleaned;
    },
  };
}
