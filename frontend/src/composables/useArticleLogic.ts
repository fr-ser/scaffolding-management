import useNotifications from "@/composables/useNotifications";
import { ArticleKind } from "@/global/types/appTypes";
import type { Article } from "@/global/types/entities";
import { isItemUnit } from "@/global/units";
import { trimStringsAndReplaceEmptyWithNull } from "@/helpers/utils";
import { i18n } from "@/i18n";

export function useArticleValidation() {
  const notifications = useNotifications();
  const { t } = i18n.global;

  return {
    validateAndCleanPayload(data: Article): Article | null {
      const cleaned = trimStringsAndReplaceEmptyWithNull(data);

      if (
        cleaned.kind === ArticleKind.heading &&
        (Boolean(cleaned.unit) || Boolean(cleaned.price))
      ) {
        notifications.showNotification(t("articles.headingWithPriceOrUnit"), "error");
        return null;
      }

      if (cleaned.kind === ArticleKind.item && (!cleaned.unit || !isItemUnit(cleaned.unit))) {
        notifications.showNotification(t("articles.unitRequired"), "error");
        return null;
      }

      if (!cleaned.title) {
        notifications.showNotification(t("articles.titleRequired"), "error");
        return null;
      }

      if (!cleaned.description) {
        notifications.showNotification(t("articles.descriptionRequired"), "error");
        return null;
      }

      return cleaned;
    },
  };
}
