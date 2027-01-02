import { type Ref, ref, watch } from "vue";

import { deleteSubOrder, isAppErrorCode } from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useDraft from "@/composables/useDraft";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import useUnsavedChanges from "@/composables/useUnsavedChanges";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { Order } from "@/global/types/entities";
import type { DraftType } from "@/helpers/draftStorage";
import { getSubOrderDraftLabel, hasSubOrderContent } from "@/helpers/subOrderDraft";
import { i18n } from "@/i18n";
import { useUserStore } from "@/store";

/** The part of the translations with the texts of each kind. */
export const subOrderMessages = {
  [DocumentKind.offer]: "offers",
  [DocumentKind.invoice]: "invoices",
  [DocumentKind.creditNote]: "creditNotes",
  [DocumentKind.overdueNotice]: "overdueNotices",
} as const;

const draftTypes: Record<DocumentKind, DraftType> = {
  [DocumentKind.offer]: "offer",
  [DocumentKind.invoice]: "invoice",
  [DocumentKind.creditNote]: "creditNote",
  [DocumentKind.overdueNotice]: "overdueNotice",
};

/** Saving, deleting, the draft and the unsaved changes of an offer, invoice, credit note or overdue notice. */
export default function useSubOrderForm<
  SubOrder extends { id: number; documents?: unknown[] },
  Payload,
  Values extends object,
  Status,
>(options: {
  kind: DocumentKind;
  order: Order;
  existingSubOrder: SubOrder | undefined;
  /** For the kinds whose status the server sets when they are issued (see "Statuses" in the README of the repository). */
  status?: {
    inForm: Ref<Status>;
    /** The status of the existing sub-order, also after its order was loaded again. */
    getStored: () => Status | undefined;
  };
  /** The values of the form, for its draft and to notice changes. */
  getValues: () => Values;
  /** Fills the form with the values of a draft. */
  restore: (values: Values) => void | Promise<void>;
  /** Whether the values are worth a draft. */
  hasContent?: (values: Values) => boolean;
  /** Validates the form: returns null after telling the user what is missing. */
  getPayload: () => Payload | null;
  create: (payload: Payload) => Promise<SubOrder>;
  update: (id: number, payload: Payload) => Promise<SubOrder>;
  /** The message for an error that the user can solve. */
  getSaveErrorMessage?: (error: unknown) => string | undefined;
  onSaved: (id: number) => void;
  onDeleted: () => void;
}) {
  const { t } = i18n.global;
  const confirm = useConfirmations();
  const notifications = useNotifications();
  const userStore = useUserStore();
  const messages = subOrderMessages[options.kind];

  /** Also set once a new sub-order was created, so that saving again updates it. */
  const savedSubOrder = ref(options.existingSubOrder) as Ref<SubOrder | undefined>;

  const { isRunning: isSaving, run: save } = useExclusiveAction(async () => {
    const payload = options.getPayload();
    if (!payload) return;

    const existingId = savedSubOrder.value?.id;
    let result: SubOrder;
    try {
      result =
        existingId === undefined
          ? await options.create(payload)
          : await options.update(existingId, payload);
    } catch (error) {
      notifications.showNotification(
        options.getSaveErrorMessage?.(error) ?? t(`${messages}.saveFailed`),
        "error",
      );
      return;
    }

    markSaved();
    if (existingId === undefined) {
      notifications.showNotification(t(`${messages}.created`));
      savedSubOrder.value = result;
    } else {
      notifications.showNotification(t(`${messages}.updated`));
    }
    options.onSaved(existingId ?? result.id);
  });

  const mayEdit = () => userStore.permissions.includes(UserPermissions.SUB_ORDERS_EDIT);
  const draft = useDraft({
    type: draftTypes[options.kind],
    orderId: options.order.id,
    isNew: () => !savedSubOrder.value,
    mayCreate: mayEdit,
    getValues: options.getValues,
    hasContent: options.hasContent ?? hasSubOrderContent,
    getLabel: (values) => getSubOrderDraftLabel(values, options.order),
    restore: options.restore,
  });
  const { hasUnsavedChanges, markSaved } = useUnsavedChanges({
    getValues: options.getValues,
    isSaving,
    isTracked: mayEdit,
    draft,
  });

  const { status } = options;
  if (status) {
    // Without this, saving the form after issuing would set the old status again.
    watch(status.getStored, (newStatus, oldStatus) => {
      if (newStatus === undefined || status.inForm.value !== oldStatus) return;
      const isUnsaved = hasUnsavedChanges.value;
      status.inForm.value = newStatus;
      if (!isUnsaved) markSaved();
    });
  }

  /** Loads the order again, which shows the number of the document and the status that the server set. */
  function onIssued() {
    options.onSaved(savedSubOrder.value!.id);
  }

  async function remove() {
    if (!(await confirm.showConfirmation(t(`${messages}.deleteConfirmation`)))) return;

    try {
      await deleteSubOrder(savedSubOrder.value!.id, options.kind);
    } catch (error) {
      notifications.showNotification(
        isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)
          ? t(`${messages}.deleteHasDocuments`)
          : t(`${messages}.deleteFailed`),
        "error",
      );
      return;
    }
    markSaved();
    notifications.showNotification(t(`${messages}.deleted`));
    options.onDeleted();
  }

  return { kind: options.kind, savedSubOrder, isSaving, save, remove, onIssued, draft };
}
