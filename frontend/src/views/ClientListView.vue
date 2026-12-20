<script setup lang="ts">
import Button from "primevue/button";
import Card from "primevue/card";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import InputText from "primevue/inputtext";
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { deleteClient, getClients, isAppErrorCode } from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import { ErrorCode, UserPermissions } from "@/global/types/backendTypes";
import type { Client } from "@/global/types/entities";
import { getClientCreatePath, getClientEditPath } from "@/helpers/routes";
import { debounce } from "@/helpers/utils";
import { useUserStore } from "@/store";

const { t } = useI18n();
const userStore = useUserStore();

const editButtonText = computed(() => {
  return userStore.permissions.includes(UserPermissions.CLIENTS_EDIT)
    ? t("common.viewOrEdit")
    : t("common.view");
});

const confirm = useConfirmations();
const notifications = useNotifications();
const clientsList = ref<Client[]>([]);

const search = ref("");
const paginationStep = 20;
const take = ref(paginationStep);
const hasMore = ref(false);

async function loadData() {
  const response = await getClients({ search: search.value, take: take.value });
  clientsList.value = response.data;
  hasMore.value = response.data.length !== response.totalCount;
}

async function loadMore() {
  take.value += paginationStep;
  await loadData();
}

function getClientLabel(client: Client) {
  let label = "";
  if (client.first_name) {
    label += client.first_name;
  }
  if (client.last_name) {
    label += ` ${client.last_name}`;
  }
  if (client.company_name) {
    label += ` -  ${client.company_name}`;
  }
  return label;
}

async function onClickDelete(client: Client) {
  const confirmationResult = await confirm.showConfirmation(t("clients.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    await deleteClient(client.id);
    loadData();
    notifications.showNotification(t("clients.deleted"));
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_ORDER)) {
      notifications.showNotification(t("clients.deleteHasOrders"), "error");
    } else {
      notifications.showNotification(t("clients.deleteFailed"), "error");
    }
  }
}

watch(search, debounce(loadData, 250));

onMounted(async () => {
  loadData();
});
</script>

<template>
  <div class="flex flex-col overflow-hidden h-full">
    <div class="flex w-full gap-x-6 mb-3">
      <IconField class="grow">
        <InputIcon class="pi pi-search" />
        <InputText
          v-model="search"
          :placeholder="t('clients.searchPlaceholder')"
          class="pl-10 w-full"
          data-testid="client-search-input"
        />
      </IconField>
      <router-link
        v-if="userStore.permissions.includes(UserPermissions.CLIENTS_EDIT)"
        :to="getClientCreatePath()"
      >
        <Button
          :label="t('clients.create')"
          rounded
          :aria-label="t('clients.createAriaLabel')"
          data-testid="client-create-button"
        />
      </router-link>
    </div>
    <div class="grow overflow-auto">
      <Card v-for="client in clientsList" :key="client.id" class="mt-2" data-testid="client-card">
        <template #content>
          <!-- on phones the buttons get their own row: beside a long title they would shrink, wrap and not line up -->
          <div class="flex flex-col sm:flex-row gap-2 sm:justify-between sm:items-center">
            <div>
              {{ getClientLabel(client) }}
            </div>
            <div class="flex flex-row gap-2 shrink-0 self-end sm:self-auto">
              <router-link :to="getClientEditPath(client.id)">
                <Button
                  :label="editButtonText"
                  icon="pi pi-pencil"
                  severity="secondary"
                  outlined
                  size="small"
                />
              </router-link>
              <Button
                v-if="userStore.permissions.includes(UserPermissions.CLIENTS_EDIT)"
                @click="onClickDelete(client)"
                :label="t('common.delete')"
                icon="pi pi-times"
                severity="danger"
                size="small"
              />
            </div>
          </div>
        </template>
      </Card>
      <div class="mt-2 flex justify-center">
        <Button v-if="hasMore" @click="loadMore">{{ t("clients.loadMore") }}</Button>
      </div>
    </div>
  </div>
</template>
