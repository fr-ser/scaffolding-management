<script setup lang="ts">
import { parseISO } from "date-fns";
import Button from "primevue/button";
import Card from "primevue/card";
import Checkbox from "primevue/checkbox";
import DatePicker from "primevue/datepicker";
import Dialog from "primevue/dialog";
import FloatLabel from "primevue/floatlabel";
import InputText from "primevue/inputtext";
import ProgressSpinner from "primevue/progressspinner";
import Select from "primevue/select";
import Textarea from "primevue/textarea";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import {
  createClient,
  deleteClient,
  getClient,
  getOrders,
  isAppErrorCode,
  updateClient,
} from "@/backendClient";
import DraftBanner from "@/components/common/DraftBanner.vue";
import { useClientValidation } from "@/composables/useClientLogic";
import useConfirmations from "@/composables/useConfirmations";
import useDraft from "@/composables/useDraft";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import useUnsavedChanges, {
  confirmClosingForms,
  discardOpenForms,
} from "@/composables/useUnsavedChanges";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { ClientCreate, ClientUpdate } from "@/global/types/dataEditTypes";
import type { Order } from "@/global/types/entities";
import { getClientListPath, getOrderEditPath } from "@/helpers/routes";
import { findText, formatDateToIsoString } from "@/helpers/utils";
import { getEnumOptions } from "@/i18n/enums";
import { useUserStore } from "@/store";

const { t } = useI18n();
const userStore = useUserStore();

const countryOptions = computed(() =>
  (["DE", "AT"] as const).map((code) => ({ name: t(`countries.${code}`), code })),
);

const confirm = useConfirmations();
const notifications = useNotifications();

const isOrderDialogVisible = ref(false);
const isOrderDialogLoading = ref(false);
const clientOrders = ref<Order[]>([]);
const paginationStep = 20;
const takeOrders = ref(paginationStep);
const hasMoreOrders = ref(false);

async function getClientOrders() {
  isOrderDialogVisible.value = true;
  isOrderDialogLoading.value = true;

  const response = await getOrders({ clientId: route.params.id as string, take: takeOrders.value });
  clientOrders.value = response.data;

  hasMoreOrders.value = response.data.length !== response.totalCount;
  isOrderDialogLoading.value = false;
}

async function loadMoreOrders() {
  takeOrders.value += paginationStep;
  const response = await getOrders({ clientId: route.params.id as string, take: takeOrders.value });
  clientOrders.value = response.data;
  hasMoreOrders.value = response.data.length !== response.totalCount;
}

async function onClickDelete() {
  const confirmationResult = await confirm.showConfirmation(t("clients.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    await deleteClient(`${route.params.id}`);
    discardOpenForms();
    router.push(getClientListPath());
    notifications.showNotification(t("clients.deleted"));
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_ORDER)) {
      notifications.showNotification(t("clients.deleteHasOrders"), "error");
    } else {
      notifications.showNotification(t("clients.deleteFailed"), "error");
    }
  }
}

const currentClient = ref<ClientUpdate>({
  country: "DE",
  reverse_vat: false,
}); // the client as shown in the frontend

const birthdayDate = ref<Date>();

const router = useRouter();
const route = useRoute();

// Not computed: the route changes before this page is left, and the form would become that of a new client.
const isEditing = Boolean(route.params.id);
const isLoaded = ref(!isEditing);
/** Also set once a new client was created, so that saving again updates it. */
const savedClientId = ref(route.params.id as string | undefined);

const clientValidation = useClientValidation();

const { isRunning: isSaving, run: onSaveClient } = useExclusiveAction(saveClient);

const mayEdit = () => userStore.permissions.includes(UserPermissions.CLIENTS_EDIT);

function getFormValues() {
  const client = currentClient.value;
  return {
    salutation: client.salutation,
    first_name: client.first_name,
    last_name: client.last_name,
    company_name: client.company_name,
    street_and_number: client.street_and_number,
    postal_code: client.postal_code,
    city: client.city,
    country: client.country,
    landline_phone: client.landline_phone,
    mobile_phone: client.mobile_phone,
    email: client.email,
    reverse_vat: client.reverse_vat,
    vat_id: client.vat_id,
    comment: client.comment,
    birthday: birthdayDate.value,
  };
}

/** The name, or another text to recognize the client by. */
function getClientLabel(client: ReturnType<typeof getFormValues>) {
  const fullName = [client.first_name, client.last_name].filter(Boolean).join(" ");
  return findText(
    client.company_name,
    fullName,
    client.street_and_number,
    client.city,
    client.postal_code,
    client.email,
    client.landline_phone,
    client.mobile_phone,
    client.vat_id,
    client.comment,
  );
}

const draft = useDraft({
  type: "client",
  isNew: () => !savedClientId.value,
  mayCreate: mayEdit,
  getValues: getFormValues,
  hasContent: (client) => getClientLabel(client) !== undefined,
  getLabel: (client) => getClientLabel(client) ?? "",
  restore({ birthday, ...client }) {
    currentClient.value = client;
    birthdayDate.value = birthday;
  },
});
const { markSaved } = useUnsavedChanges({
  getValues: getFormValues,
  isSaving,
  isTracked: () => isLoaded.value && mayEdit(),
  draft,
});

async function saveClient() {
  const requestBody = {
    ...currentClient.value,
  };
  // an empty string becomes null in the validation, which removes a cleared birthday
  requestBody.birthday = birthdayDate.value ? formatDateToIsoString(birthdayDate.value) : "";

  const cleanPayload = clientValidation.validateAndCleanPayload(requestBody);
  if (!cleanPayload) return;

  try {
    if (savedClientId.value) {
      await updateClient(savedClientId.value, cleanPayload);
    } else {
      savedClientId.value = (await createClient(cleanPayload as ClientCreate)).id;
    }
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED)) {
      notifications.showNotification(t("clients.reverseChargeVatIdRequired"), "error");
    } else {
      notifications.showNotification(t("clients.saveFailed"), "error");
    }
    return;
  }
  markSaved();
  if (isEditing) {
    notifications.showNotification(t("clients.updated"));
  } else {
    notifications.showNotification(t("clients.created"));
    // awaited, as the save button could create another client until the page is left
    await router.push(getClientListPath());
  }
}

async function onClientList() {
  if (!(await confirmClosingForms())) return;
  router.push(getClientListPath());
}

onMounted(async () => {
  if (isEditing) {
    const clientData = await getClient(route.params.id as string);

    currentClient.value = {
      ...clientData,
      country: clientData.country || "DE",
      reverse_vat: clientData.reverse_vat ?? false,
    };

    birthdayDate.value = clientData.birthday ? parseISO(clientData.birthday) : undefined;
    markSaved();
    isLoaded.value = true;
  }
});
</script>

<template>
  <div class="flex flex-row justify-between">
    <Button
      data-testid="return-button"
      @click="onClientList"
      icon="pi pi-arrow-left"
      size="small"
      severity="secondary"
      text
      raised
    />
    <div v-if="userStore.permissions.includes(UserPermissions.CLIENTS_EDIT)" class="flex gap-x-2">
      <Button @click="onSaveClient" :loading="isSaving" :label="t('common.save')" text raised />
      <Button
        @click="onClickDelete"
        v-if="isEditing"
        :label="t('common.delete')"
        severity="danger"
        text
        raised
      />
    </div>
  </div>
  <DraftBanner :draft="draft" />
  <div class="grid grid-cols-1 sm:grid-cols-2 sm:gap-2 xl:grid-cols-4 xl:gap-4">
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">{{ t("clients.sections.name") }}</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <FloatLabel class="w-full md:w-56">
            <Select
              id="salutation"
              v-model="currentClient.salutation"
              :options="getEnumOptions('clientSalutation')"
              optionLabel="label"
              optionValue="value"
              class="w-full md:w-[14rem]"
              data-testid="salutation-select"
            />
            <label for="salutation">{{ t("clients.fields.salutation") }}</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="first-name" v-model="currentClient.first_name" class="w-full" />
            <label for="first-name">{{ t("clients.fields.firstName") }}</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="last-name" v-model="currentClient.last_name" class="w-full" />
            <label for="last-name">{{ t("clients.fields.lastName") }}</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="company-name" v-model="currentClient.company_name" class="w-full" />
            <label for="company-name">{{ t("clients.fields.companyName") }}</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">{{ t("clients.sections.address") }}</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <FloatLabel>
            <InputText id="street" v-model="currentClient.street_and_number" class="w-full" />
            <label for="street">{{ t("clients.fields.streetAndNumber") }}</label>
          </FloatLabel>

          <FloatLabel>
            <InputText id="plz" v-model="currentClient.postal_code" class="w-full" />
            <label for="plz">{{ t("clients.fields.postalCode") }}</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="city" v-model="currentClient.city" class="w-full" />
            <label for="city">{{ t("clients.fields.city") }}</label>
          </FloatLabel>
          <FloatLabel>
            <Select
              id="country"
              v-model="currentClient.country"
              :options="countryOptions"
              optionLabel="name"
              optionValue="code"
              class="w-full"
              data-testid="country-select"
            />
            <label for="country">{{ t("clients.fields.country") }}</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">{{ t("clients.sections.contact") }}</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <FloatLabel>
            <InputText id="landline" v-model="currentClient.landline_phone" class="w-full" />
            <label for="landline">{{ t("clients.fields.landlinePhone") }}</label>
          </FloatLabel>

          <FloatLabel>
            <InputText id="mobil" v-model="currentClient.mobile_phone" class="w-full" />
            <label for="mobil">{{ t("clients.fields.mobilePhone") }}</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="email" v-model="currentClient.email" class="w-full" />
            <label for="email">{{ t("clients.fields.email") }}</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">{{ t("clients.sections.other") }}</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <div class="flex items-center gap-2">
            <Checkbox inputId="reverse-vat" v-model="currentClient.reverse_vat" :binary="true" />
            <label for="reverse-vat" class="text-sm cursor-pointer">{{
              t("clients.fields.reverseCharge")
            }}</label>
          </div>
          <FloatLabel>
            <InputText id="vat-id" v-model="currentClient.vat_id" class="w-full" />
            <label for="vat-id">{{ t("clients.fields.vatId") }}</label>
          </FloatLabel>
          <FloatLabel>
            <DatePicker
              id="birthday"
              v-model="birthdayDate"
              dateFormat="dd/mm/yy"
              showIcon
              iconDisplay="input"
            />
            <label for="birthday">{{ t("clients.fields.birthday") }}</label>
          </FloatLabel>
          <FloatLabel>
            <Textarea
              id="comment"
              v-model="currentClient.comment"
              class="w-full"
              autoResize
              rows="5"
              cols="30"
            />
            <label for="comment">{{ t("clients.fields.comment") }}</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
  </div>

  <div class="font-bold my-2">{{ t("clients.sections.orders") }}</div>
  <div class="flex flex-row gap-4">
    <Button
      @click="getClientOrders"
      :label="t('clients.showOrders')"
      severity="secondary"
      outlined
      raised
      size="small"
      data-testid="show-orders-button"
    />
  </div>
  <Dialog
    class="w-full sm:w-4/6"
    v-model:visible="isOrderDialogVisible"
    modal
    :header="t('clients.ordersDialogHeader')"
  >
    <div v-if="isOrderDialogLoading" class="flex justify-center">
      <ProgressSpinner />
    </div>
    {{ clientOrders.length === 0 ? t("clients.noOrders") : null }}
    <router-link
      class="block mt-2"
      :to="getOrderEditPath(order.id)"
      v-for="order in clientOrders"
      :key="order.id"
    >
      <div
        class="border border-slate-300 hover:border-primary ps-4 py-1"
        data-testid="client-order"
      >
        {{ order.id }} - {{ order.title }}
      </div>
    </router-link>
    <div class="flex flex-row justify-center mt-4">
      <Button v-if="hasMoreOrders" @click="loadMoreOrders" data-testid="show-more-button">{{
        t("clients.loadMoreOrders")
      }}</Button>
    </div>
  </Dialog>
</template>
