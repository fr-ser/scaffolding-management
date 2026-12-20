import { deleteOrder, isAppErrorCode } from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import { ArticleKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type {
  CreditNoteCreate,
  CreditNoteUpdate,
  InvoiceCreate,
  InvoiceUpdate,
  OfferCreate,
  OfferUpdate,
  OrderCreate,
  OrderUpdate,
  OverdueNoticeCreate,
  OverdueNoticeUpdate,
} from "@/global/types/dataEditTypes";
import type { OrderItem } from "@/global/types/entities";
import { isItemUnit } from "@/global/units";
import { trimStringsAndReplaceEmptyWithNull } from "@/helpers/utils";
import { i18n } from "@/i18n";

export default function useOrderLogic() {
  const notifications = useNotifications();
  const confirm = useConfirmations();
  const { t } = i18n.global;

  return {
    async deleteOrderWithConfirmation(orderId: string): Promise<boolean> {
      const confirmationResult = await confirm.showConfirmation(t("orders.deleteConfirmation"));
      if (!confirmationResult) return false;

      try {
        await deleteOrder(orderId);
      } catch (error) {
        if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)) {
          notifications.showNotification(t("orders.deleteHasDocuments"), "error", 6000);
        } else {
          notifications.showNotification(t("orders.deleteFailed"), "error");
        }
        return false;
      }
      notifications.showNotification(t("orders.deleted"));
      return true;
    },
  };
}

export function useOrderValidation() {
  const notifications = useNotifications();
  const { t } = i18n.global;

  return {
    validateAndCleanPayload<T extends OrderCreate | OrderUpdate>(data: T): T | null {
      const cleaned = trimStringsAndReplaceEmptyWithNull(data);

      if (!cleaned.title) {
        notifications.showNotification(t("orders.titleRequired"), "error");
        return null;
      }

      if (!cleaned.client_id) {
        notifications.showNotification(t("orders.clientRequired"), "error");
        return null;
      }

      return cleaned;
    },
  };
}

export function useOfferValidation() {
  const notifications = useNotifications();
  const { t } = i18n.global;

  return {
    validateAndCleanPayload<T extends OfferUpdate | OfferCreate>(data: T): T | null {
      if (!data.items || data.items.length === 0) {
        notifications.showNotification(t("subOrders.positionRequired"), "error");
        return null;
      }

      const cleanedItems = data.items.map(trimStringsAndReplaceEmptyWithNull);
      const cleaned = { ...trimStringsAndReplaceEmptyWithNull(data), items: cleanedItems };

      if (!validateOfferOrInvoiceItems(cleaned.items, notifications)) return null;

      return cleaned;
    },
  };
}

export function useInvoiceValidation() {
  const notifications = useNotifications();
  const { t } = i18n.global;

  return {
    validateAndCleanPayload<T extends InvoiceUpdate | InvoiceCreate>(data: T): T | null {
      if (!data.items || data.items.length === 0) {
        notifications.showNotification(t("subOrders.positionRequired"), "error");
        return null;
      }

      const cleanedItems = data.items.map(trimStringsAndReplaceEmptyWithNull);
      const cleaned = { ...trimStringsAndReplaceEmptyWithNull(data), items: cleanedItems };

      if (!cleaned.service_dates || cleaned.service_dates.length === 0) {
        notifications.showNotification(t("invoices.serviceDateRequired"), "error");
        return null;
      }

      if (!validateOfferOrInvoiceItems(cleaned.items, notifications)) return null;

      return cleaned;
    },
  };
}

function validateOfferOrInvoiceItems(
  items: Omit<OrderItem, "id">[],
  notifications: ReturnType<typeof useNotifications>,
): boolean {
  const { t } = i18n.global;
  for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
    const item = items[itemIndex];
    const index = itemIndex + 1;
    if (!item.title) {
      notifications.showNotification(t("positions.titleRequired", { index }), "error");
      return false;
    }

    if (!item.description) {
      notifications.showNotification(t("positions.descriptionRequired", { index }), "error");
      return false;
    }

    // a price of 0 is valid (e.g. a free position), a quantity of 0 is not
    if (item.kind === ArticleKind.item && (!item.unit || !item.amount || item.price == null)) {
      notifications.showNotification(t("positions.itemFieldsRequired", { index }), "error");
      return false;
    }

    if (item.kind === ArticleKind.item && item.unit && !isItemUnit(item.unit)) {
      notifications.showNotification(
        t("positions.unitOutdated", { index, unit: item.unit }),
        "error",
      );
      return false;
    }
  }
  return true;
}

export function useCreditNoteValidation() {
  const notifications = useNotifications();
  const { t } = i18n.global;

  return {
    validateAndCleanPayload<T extends CreditNoteCreate | CreditNoteUpdate>(data: T): T | null {
      if (!data.referenced_invoice_document_ids?.length) {
        notifications.showNotification(t("creditNotes.invoiceRequired"), "error");
        return null;
      }
      if (!data.items || data.items.length === 0) {
        notifications.showNotification(t("subOrders.positionRequired"), "error");
        return null;
      }

      const cleanedItems = data.items.map(trimStringsAndReplaceEmptyWithNull);
      const cleaned = { ...trimStringsAndReplaceEmptyWithNull(data), items: cleanedItems };

      if (!validateOfferOrInvoiceItems(cleaned.items, notifications)) return null;

      return cleaned;
    },
  };
}

export function useOverdueNoticeValidation() {
  const notifications = useNotifications();
  const { t } = i18n.global;

  return {
    validateAndCleanPayload<T extends OverdueNoticeCreate | OverdueNoticeUpdate>(
      data: T,
    ): T | null {
      if (!data.invoice_documents || data.invoice_documents.length === 0) {
        notifications.showNotification(t("overdueNotices.invoiceDocumentRequired"), "error");
        return null;
      }

      const cleaned = trimStringsAndReplaceEmptyWithNull(data);

      return cleaned;
    },
  };
}

/**
 * The "Hinweis Standmiete" heading (German in every language of the web interface, as it is printed on the documents) that new offers and invoices get as their last position.
 * It only informs the client about the rent for extensions beyond four weeks and charges nothing:
 * 5 % of the net sum per calendar week above 1000 € net, 10 % up to and including 1000 €.
 * It is computed from the current items while the sub-order is new and stored as a plain heading on save,
 * so editing a saved offer or invoice does not update the percentage.
 */
export function getAutomaticRentalNote(netSum: number) {
  const percentage = netSum > 1000 ? "5" : "10";
  return {
    kind: ArticleKind.heading,
    title: "Hinweis Standmiete",
    description: `Bei Verlängerung über vier Wochen berechnen wir ${percentage}% von der Nettosumme pro KW.`,
  };
}
