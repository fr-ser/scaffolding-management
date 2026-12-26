<script setup lang="ts">
import { parseISO } from "date-fns";
import Button from "primevue/button";
import DatePicker from "primevue/datepicker";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { createOffer, deleteSubOrder, isAppErrorCode, updateOffer } from "@/backendClient";
import DraftBanner from "@/components/common/DraftBanner.vue";
import CreateDocumentButton from "@/components/orders/CreateDocumentButton.vue";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import useConfirmations from "@/composables/useConfirmations";
import useDraft from "@/composables/useDraft";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import { getAutomaticRentalNote, useOfferValidation } from "@/composables/useOrderLogic";
import useUnsavedChanges from "@/composables/useUnsavedChanges";
import { getInvoiceNetSum } from "@/global/invoiceCalculations";
import { DocumentKind, OfferStatus } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { OfferItemCreate } from "@/global/types/dataEditTypes";
import type { Offer, Order } from "@/global/types/entities";
import { getSubOrderDraftLabel, hasSubOrderContent } from "@/helpers/subOrderDraft";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";
import { useUserStore } from "@/store";

const props = defineProps<{
  existingOffer?: Offer;
  order: Order;
  isReverseVat?: boolean;
}>();

// we create this intermediate variable to allow setting the offer after saving
const finalExistingSubOrder = ref<Offer | undefined>(props.existingOffer);

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();

const { t } = useI18n();
const confirm = useConfirmations();
const notifications = useNotifications();
const userStore = useUserStore();

const hasAutomaticRentalNote = ref(!props.existingOffer);

const status = ref(finalExistingSubOrder.value?.status || OfferStatus.initial);
const description = ref(finalExistingSubOrder.value?.description || "");
const offerItemsArray = ref<OfferItemCreate[]>(finalExistingSubOrder.value?.items || []);
const offerDate = ref<Date>(
  finalExistingSubOrder.value ? parseISO(finalExistingSubOrder.value.offer_date) : new Date(),
);
const validityDate = ref<Date>(
  finalExistingSubOrder.value
    ? parseISO(finalExistingSubOrder.value.offer_valid_until)
    : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14 days in milliseconds
);

async function onDeleteOffer() {
  const confirmationResult = await confirm.showConfirmation(t("offers.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    await deleteSubOrder(finalExistingSubOrder.value!.id, DocumentKind.offer);
    markSaved();
    notifications.showNotification(t("offers.deleted"));
    emit("deleted");
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_DOCUMENT)) {
      notifications.showNotification(t("offers.deleteHasDocuments"), "error");
    } else {
      notifications.showNotification(t("offers.deleteFailed"), "error");
    }
  }
}

const validation = useOfferValidation();

const { isRunning: isSaving, run: onSaveOffer } = useExclusiveAction(saveOffer);

function getFormValues() {
  return {
    status: status.value,
    description: description.value,
    offer_date: offerDate.value,
    offer_valid_until: validityDate.value,
    items: offerItemsArray.value,
    has_automatic_rental_note: hasAutomaticRentalNote.value,
  };
}

const mayEdit = () => userStore.permissions.includes(UserPermissions.SUB_ORDERS_EDIT);
const draft = useDraft({
  type: "offer",
  orderId: props.order.id,
  isNew: () => !finalExistingSubOrder.value,
  mayCreate: mayEdit,
  getValues: getFormValues,
  hasContent: hasSubOrderContent,
  getLabel: (values) => getSubOrderDraftLabel(values, props.order),
  restore(values) {
    status.value = values.status;
    description.value = values.description;
    offerDate.value = values.offer_date;
    validityDate.value = values.offer_valid_until;
    offerItemsArray.value = values.items;
    hasAutomaticRentalNote.value = values.has_automatic_rental_note;
  },
});
const { markSaved } = useUnsavedChanges({
  getValues: getFormValues,
  isSaving,
  isTracked: mayEdit,
  draft,
});

async function saveOffer() {
  const payloadItems: OfferItemCreate[] = [...offerItemsArray.value];
  if (hasAutomaticRentalNote.value) {
    payloadItems.push(getAutomaticRentalNote(getInvoiceNetSum(offerItemsArray.value)));
  }

  const payload = validation.validateAndCleanPayload({
    order_id: props.order.id,
    status: status.value,
    description: description.value,
    offer_date: offerDate.value ? formatDateToIsoString(offerDate.value) : "",
    offer_valid_until: validityDate.value ? formatDateToIsoString(validityDate.value) : "",
    items: payloadItems,
  });
  if (!payload) return;

  if (finalExistingSubOrder.value != null) {
    await updateOffer(finalExistingSubOrder.value.id, payload);
    markSaved();
    notifications.showNotification(t("offers.updated"));
    emit("saved", finalExistingSubOrder.value.id);
  } else {
    const newOffer = await createOffer(payload);
    markSaved();
    notifications.showNotification(t("offers.created"));
    finalExistingSubOrder.value = newOffer;
    emit("saved", newOffer.id);
  }
}

function onUpdatePositions(positions: OfferItemCreate[]) {
  offerItemsArray.value = positions;
}
</script>

<template>
  <DraftBanner :draft="draft" />
  <div class="flex flex-row flex-wrap gap-y-2 gap-x-8 sm:justify-end">
    <CreateDocumentButton
      v-if="finalExistingSubOrder"
      :kind="DocumentKind.offer"
      :id="finalExistingSubOrder.id"
    />
    <div class="grow" />
    <Button
      v-if="finalExistingSubOrder"
      @click="onDeleteOffer"
      :label="t('offers.delete')"
      severity="danger"
      text
      raised
    />
    <Button @click="onSaveOffer" :loading="isSaving" :label="t('offers.save')" text raised />
  </div>
  <section
    class="mt-10 flex flex-col justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:flex-wrap sm:items-center"
  >
    <FloatLabel>
      <DatePicker
        id="offer-date"
        v-model="offerDate"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label for="offer-date">{{ t("offers.fields.offerDate") }}</label>
    </FloatLabel>
    <FloatLabel>
      <DatePicker
        id="offered-until"
        v-model="validityDate"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label for="offered-until">{{ t("offers.fields.validUntil") }}</label>
    </FloatLabel>
    <FloatLabel class="min-w-32">
      <Select
        id="offer-status"
        v-model="status"
        :options="getEnumOptions('offerStatus')"
        optionLabel="label"
        optionValue="value"
        class="w-full"
      />
      <label for="offer-status">{{ t("offers.fields.status") }}</label>
    </FloatLabel>
  </section>
  <FloatLabel class="mt-8">
    <Textarea id="description" v-model="description" class="w-full" autoResize rows="2" cols="30" />
    <label for="description">{{ t("subOrders.description") }}</label>
  </FloatLabel>

  <Divider />

  <SubOrderPositions
    :is-reverse-vat="isReverseVat"
    :vat-date="offerDate || new Date()"
    :sub-order-positions="offerItemsArray"
    @update-positions="onUpdatePositions"
    :has-automatic-rental-note="hasAutomaticRentalNote"
    @remove-automatic-rental-note="hasAutomaticRentalNote = false"
  />
</template>
