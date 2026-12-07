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
import { useRoute, useRouter } from "vue-router";

import {
  createClient,
  deleteClient,
  getClient,
  getOrders,
  isAppErrorCode,
  updateClient,
} from "@/backendClient";
import { REVERSE_CHARGE_VAT_ID_MESSAGE, useClientValidation } from "@/composables/useClientLogic";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import { getCountryName } from "@/global/helpers";
import { ClientSalutation } from "@/global/types/appTypes";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { ClientCreate, ClientUpdate } from "@/global/types/dataEditTypes";
import type { Order } from "@/global/types/entities";
import { getClientListPath, getOrderEditPath } from "@/helpers/routes";
import { formatDateToIsoString } from "@/helpers/utils";
import { useUserStore } from "@/store";

const userStore = useUserStore();

const countryOptions = ["DE", "AT"].map((code) => ({
  name: getCountryName(code),
  code,
}));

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
  const confirmationResult = await confirm.showConfirmation(
    "Sind Sie sich sicher, dass der Kunde gelöscht werden soll?",
  );
  if (!confirmationResult) return;

  try {
    await deleteClient(`${route.params.id}`);
    router.push(getClientListPath());
    notifications.showNotification("Der Kunde wurde gelöscht");
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_ORDER)) {
      notifications.showNotification(
        "Es existieren noch Aufträge für diesen Kunden. Diese müssen zuerst gelöscht werden.",
        "error",
      );
    } else {
      notifications.showNotification("Der Kunde konnte nicht gelöscht werden.", "error");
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

const isEditing = computed(() => {
  return Boolean(route.params.id);
});

const clientValidation = useClientValidation();

const onSaveClient = async () => {
  const requestBody = {
    ...currentClient.value,
  };
  // an empty string becomes null in the validation, which removes a cleared birthday
  requestBody.birthday = birthdayDate.value ? formatDateToIsoString(birthdayDate.value) : "";

  const cleanPayload = clientValidation.validateAndCleanPayload(requestBody);
  if (!cleanPayload) return;

  try {
    if (isEditing.value) {
      await updateClient(`${route.params.id}`, cleanPayload);
    } else {
      await createClient(cleanPayload as ClientCreate);
    }
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.REVERSE_CHARGE_VAT_ID_REQUIRED)) {
      notifications.showNotification(REVERSE_CHARGE_VAT_ID_MESSAGE, "error");
    } else {
      notifications.showNotification("Der Kunde konnte nicht gespeichert werden.", "error");
    }
    return;
  }
  if (isEditing.value) {
    notifications.showNotification("Die Änderung der Kundendaten wurde gespeichert");
  } else {
    router.push(getClientListPath());
    notifications.showNotification("Ein neuer Kunde wurde erstellt");
  }
};

function onClientList() {
  router.push(getClientListPath());
}

onMounted(async () => {
  if (isEditing.value) {
    const clientData = await getClient(route.params.id as string);

    currentClient.value = {
      ...clientData,
      country: clientData.country || "DE",
      reverse_vat: clientData.reverse_vat ?? false,
    };

    birthdayDate.value = clientData.birthday ? parseISO(clientData.birthday) : undefined;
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
      <Button @click="onSaveClient" label="Speichern" text raised />
      <Button
        @click="onClickDelete"
        v-if="isEditing"
        label="Löschen"
        severity="danger"
        text
        raised
      />
    </div>
  </div>
  <div class="grid grid-cols-1 sm:grid-cols-2 sm:gap-2 xl:grid-cols-4 xl:gap-4">
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">Name</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <FloatLabel class="w-full md:w-56">
            <Select
              id="salutation"
              v-model="currentClient.salutation"
              :options="Object.values(ClientSalutation)"
              class="w-full md:w-[14rem]"
              data-testid="salutation-select"
            />
            <label for="salutation">Anrede</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="first-name" v-model="currentClient.first_name" class="w-full" />
            <label for="first-name">Vorname</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="last-name" v-model="currentClient.last_name" class="w-full" />
            <label for="last-name">Nachname</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="company-name" v-model="currentClient.company_name" class="w-full" />
            <label for="company-name">Firma</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">Adresse</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <FloatLabel>
            <InputText id="street" v-model="currentClient.street_and_number" class="w-full" />
            <label for="street">Straße und Nr.</label>
          </FloatLabel>

          <FloatLabel>
            <InputText id="plz" v-model="currentClient.postal_code" class="w-full" />
            <label for="plz">PLZ</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="city" v-model="currentClient.city" class="w-full" />
            <label for="city">Stadt</label>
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
            <label for="country">Land</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">Kontakt</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <FloatLabel>
            <InputText id="landline" v-model="currentClient.landline_phone" class="w-full" />
            <label for="landline">Festnetz</label>
          </FloatLabel>

          <FloatLabel>
            <InputText id="mobil" v-model="currentClient.mobile_phone" class="w-full" />
            <label for="mobil">Mobil</label>
          </FloatLabel>
          <FloatLabel>
            <InputText id="email" v-model="currentClient.email" class="w-full" />
            <label for="email">E-Mail</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
    <Card class="my-2">
      <template #content>
        <div class="mb-4 font-bold">Sonstiges</div>
        <div class="card flex flex-col justify-center gap-y-6">
          <div class="flex items-center gap-2">
            <Checkbox inputId="reverse-vat" v-model="currentClient.reverse_vat" :binary="true" />
            <label for="reverse-vat" class="text-sm cursor-pointer"
              >Reverse Charge (Steuerschuldnerschaft des Leistungsempfängers)</label
            >
          </div>
          <FloatLabel>
            <InputText id="vat-id" v-model="currentClient.vat_id" class="w-full" />
            <label for="vat-id">USt-IdNr.</label>
          </FloatLabel>
          <FloatLabel>
            <DatePicker
              id="birthday"
              v-model="birthdayDate"
              dateFormat="dd/mm/yy"
              showIcon
              iconDisplay="input"
            />
            <label for="birthday">Geburtstag</label>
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
            <label for="comment">Kommentar</label>
          </FloatLabel>
        </div>
      </template>
    </Card>
  </div>

  <div class="font-bold my-2">Aufträge</div>
  <div class="flex flex-row gap-4">
    <Button
      @click="getClientOrders"
      label="Aufträge des Kunden anzeigen"
      severity="secondary"
      outlined
      raised
      size="small"
      data-testid="show-orders-button"
    />
  </div>
  <Dialog class="w-full sm:w-4/6" v-model:visible="isOrderDialogVisible" modal header="Aufträge">
    <div v-if="isOrderDialogLoading" class="flex justify-center">
      <ProgressSpinner />
    </div>
    {{ clientOrders.length === 0 ? "Keine Aufträge vorhanden" : null }}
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
      <Button v-if="hasMoreOrders" @click="loadMoreOrders" data-testid="show-more-button"
        >Weitere Aufträge laden</Button
      >
    </div>
  </Dialog>
</template>
