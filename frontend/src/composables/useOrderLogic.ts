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

export default function useOrderLogic() {
  const notifications = useNotifications();
  const confirm = useConfirmations();

  return {
    async deleteOrderWithConfirmation(orderId: string): Promise<boolean> {
      const confirmationResult = await confirm.showConfirmation(
        "Sind Sie sich sicher, dass der Auftrag gelöscht werden soll?",
      );
      if (!confirmationResult) return false;

      try {
        await deleteOrder(orderId);
      } catch (error) {
        if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)) {
          notifications.showNotification(
            "Es müssen zuerst die Dokumente des Auftrags gelöscht werden bevor der Auftrag gelöscht werden kann.",
            "error",
            6000,
          );
        } else {
          notifications.showNotification("Der Auftrag konnte nicht gelöscht werden.", "error");
        }
        return false;
      }
      notifications.showNotification("Der Auftrag wurde gelöscht");
      return true;
    },
  };
}

export function useOrderValidation() {
  const notifications = useNotifications();

  return {
    validateAndCleanPayload<T extends OrderCreate | OrderUpdate>(data: T): T | null {
      const cleaned = trimStringsAndReplaceEmptyWithNull(data);

      if (!cleaned.title) {
        notifications.showNotification("Ein Titel ist nötig", "error");
        return null;
      }

      if (!cleaned.client_id) {
        notifications.showNotification("Ein Kunde ist nötig", "error");
        return null;
      }

      return cleaned;
    },
  };
}

export function useOfferValidation() {
  const notifications = useNotifications();

  return {
    validateAndCleanPayload<T extends OfferUpdate | OfferCreate>(data: T): T | null {
      if (!data.items || data.items.length === 0) {
        notifications.showNotification("Mindestens eine Position ist nötig", "error");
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

  return {
    validateAndCleanPayload<T extends InvoiceUpdate | InvoiceCreate>(data: T): T | null {
      if (!data.items || data.items.length === 0) {
        notifications.showNotification("Mindestens eine Position ist nötig", "error");
        return null;
      }

      const cleanedItems = data.items.map(trimStringsAndReplaceEmptyWithNull);
      const cleaned = { ...trimStringsAndReplaceEmptyWithNull(data), items: cleanedItems };

      if (!cleaned.service_dates || cleaned.service_dates.length === 0) {
        notifications.showNotification("Mindestens ein Leistungsdatum ist nötig", "error");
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
  for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
    const item = items[itemIndex];
    if (!item.title) {
      notifications.showNotification(`Position ${itemIndex + 1}: Ein Titel ist nötig`, "error");
      return false;
    }

    if (!item.description) {
      notifications.showNotification(
        `Position ${itemIndex + 1}: Eine Beschreibung ist nötig`,
        "error",
      );
      return false;
    }

    // a price of 0 is valid (e.g. a free position), a quantity of 0 is not
    if (item.kind === ArticleKind.item && (!item.unit || !item.amount || item.price == null)) {
      notifications.showNotification(
        `Position ${itemIndex + 1}: Ein Artikel muss Anzahl, Preis und Einheit haben`,
        "error",
      );
      return false;
    }

    if (item.kind === ArticleKind.item && item.unit && !isItemUnit(item.unit)) {
      notifications.showNotification(
        `Position ${itemIndex + 1}: Die Einheit "${item.unit}" ist veraltet. Bitte eine Einheit aus der Liste wählen`,
        "error",
      );
      return false;
    }
  }
  return true;
}

export function useCreditNoteValidation() {
  const notifications = useNotifications();

  return {
    validateAndCleanPayload<T extends CreditNoteCreate | CreditNoteUpdate>(data: T): T | null {
      if (!data.referenced_invoice_document_ids?.length) {
        notifications.showNotification("Mindestens eine Rechnung muss ausgewählt werden", "error");
        return null;
      }
      if (!data.items || data.items.length === 0) {
        notifications.showNotification("Mindestens eine Position ist nötig", "error");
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

  return {
    validateAndCleanPayload<T extends OverdueNoticeCreate | OverdueNoticeUpdate>(
      data: T,
    ): T | null {
      if (!data.invoice_documents || data.invoice_documents.length === 0) {
        notifications.showNotification("Mindestens ein Rechnungsdokument ist nötig", "error");
        return null;
      }

      const cleaned = trimStringsAndReplaceEmptyWithNull(data);

      return cleaned;
    },
  };
}

/**
 * The "Hinweis Standmiete" heading that new offers and invoices get as their last position.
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
