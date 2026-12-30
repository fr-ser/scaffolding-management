<script setup lang="ts">
import { parseISO } from "date-fns";
import DatePicker from "primevue/datepicker";
import Divider from "primevue/divider";
import FloatLabel from "primevue/floatlabel";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { ref, useId } from "vue";
import { useI18n } from "vue-i18n";

import { createOffer, updateOffer } from "@/backendClient";
import SubOrderPositions from "@/components/orders/SubOrderPositions.vue";
import SubOrderToolbar from "@/components/orders/SubOrderToolbar.vue";
import { useOfferValidation } from "@/composables/useOrderLogic";
import useSubOrderForm from "@/composables/useSubOrderForm";
import { getInvoiceNetSum } from "@/global/invoiceCalculations";
import { getAutomaticRentalNote } from "@/global/rentalNote";
import { DocumentKind, OfferStatus } from "@/global/types/appTypes";
import type { OfferItemCreate } from "@/global/types/dataEditTypes";
import type { Offer, Order } from "@/global/types/entities";
import { formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";

const props = defineProps<{
  existingOffer?: Offer;
  order: Order;
  isReverseVat?: boolean;
}>();

const emit = defineEmits<{
  deleted: [];
  saved: [id: number];
}>();

const { t } = useI18n();
// several sub-orders can be on the page, so the plain names would not be unique
const formId = useId();

const hasAutomaticRentalNote = ref(!props.existingOffer);

const status = ref(props.existingOffer?.status || OfferStatus.initial);
const description = ref(props.existingOffer?.description || "");
const offerItemsArray = ref<OfferItemCreate[]>(props.existingOffer?.items || []);
const offerDate = ref<Date>(
  props.existingOffer ? parseISO(props.existingOffer.offer_date) : new Date(),
);
const validityDate = ref<Date>(
  props.existingOffer
    ? parseISO(props.existingOffer.offer_valid_until)
    : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14 days in milliseconds
);

const validation = useOfferValidation();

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

function getPayload() {
  const payloadItems: OfferItemCreate[] = [...offerItemsArray.value];
  if (hasAutomaticRentalNote.value) {
    payloadItems.push(getAutomaticRentalNote(getInvoiceNetSum(offerItemsArray.value)));
  }

  return validation.validateAndCleanPayload({
    order_id: props.order.id,
    status: status.value,
    description: description.value,
    offer_date: offerDate.value ? formatDateToIsoString(offerDate.value) : "",
    offer_valid_until: validityDate.value ? formatDateToIsoString(validityDate.value) : "",
    items: payloadItems,
  });
}

const form = useSubOrderForm({
  kind: DocumentKind.offer,
  order: props.order,
  existingSubOrder: props.existingOffer,
  status: { inForm: status, getStored: () => props.existingOffer?.status },
  getValues: getFormValues,
  restore(values) {
    status.value = values.status;
    description.value = values.description;
    offerDate.value = values.offer_date;
    validityDate.value = values.offer_valid_until;
    offerItemsArray.value = values.items;
    hasAutomaticRentalNote.value = values.has_automatic_rental_note;
  },
  getPayload,
  create: createOffer,
  update: updateOffer,
  onSaved: (id) => emit("saved", id),
  onDeleted: () => emit("deleted"),
});

function onUpdatePositions(positions: OfferItemCreate[]) {
  offerItemsArray.value = positions;
}
</script>

<template>
  <SubOrderToolbar :form="form" />
  <section
    class="mt-10 flex flex-col justify-items-start gap-x-2 gap-y-6 sm:flex-row sm:flex-wrap sm:items-center"
  >
    <FloatLabel>
      <DatePicker
        :inputId="`${formId}-offer-date`"
        v-model="offerDate"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label :for="`${formId}-offer-date`">{{ t("offers.fields.offerDate") }}</label>
    </FloatLabel>
    <FloatLabel>
      <DatePicker
        :inputId="`${formId}-offered-until`"
        v-model="validityDate"
        dateFormat="dd/mm/yy"
        showIcon
        iconDisplay="input"
      />
      <label :for="`${formId}-offered-until`">{{ t("offers.fields.validUntil") }}</label>
    </FloatLabel>
    <FloatLabel class="min-w-32">
      <Select
        :id="`${formId}-offer-status`"
        v-model="status"
        :options="getEnumOptions('offerStatus')"
        optionLabel="label"
        optionValue="value"
        class="w-full"
      />
      <label :for="`${formId}-offer-status`">{{ t("offers.fields.status") }}</label>
    </FloatLabel>
  </section>
  <FloatLabel class="mt-8">
    <Textarea
      :id="`${formId}-description`"
      v-model="description"
      class="w-full"
      autoResize
      rows="2"
      cols="30"
    />
    <label :for="`${formId}-description`">{{ t("subOrders.description") }}</label>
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
