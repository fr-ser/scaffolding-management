<script setup lang="ts">
import Button from "primevue/button";
import Card from "primevue/card";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import InputText from "primevue/inputtext";
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";

import { getOrders } from "@/backendClient";
import useOrderLogic from "@/composables/useOrderLogic";
import usePaginatedList from "@/composables/usePaginatedList";
import { UserPermissions } from "@/global/types/backendTypes";
import type { Order } from "@/global/types/entities";
import { getOrderCreatePath, getOrderEditPath } from "@/helpers/routes";
import { useUserStore } from "@/store";

const { t } = useI18n();
const userStore = useUserStore();
const { deleteOrderWithConfirmation } = useOrderLogic();

const editButtonText = computed(() => {
  return userStore.permissions.includes(UserPermissions.ORDERS_UPDATE)
    ? t("common.viewOrEdit")
    : t("common.view");
});

const {
  items: ordersList,
  search,
  hasMore,
  load,
  loadMore,
} = usePaginatedList(getOrders, { isKeptInUrl: true });

async function onClickDeleteOrder(order: Order) {
  const success = await deleteOrderWithConfirmation(order.id);
  if (success) {
    load();
  }
}

onMounted(load);
</script>

<template>
  <div class="flex flex-col overflow-hidden h-full">
    <div class="flex w-full gap-x-6 mb-3">
      <IconField class="grow">
        <InputIcon class="pi pi-search" />
        <InputText
          v-model="search"
          :placeholder="t('orders.searchPlaceholder')"
          class="pl-10 w-full"
          data-testid="order-search-input"
        />
      </IconField>
      <router-link
        v-if="userStore.permissions.includes(UserPermissions.ORDERS_CREATE_DELETE)"
        :to="getOrderCreatePath()"
      >
        <Button
          :label="t('orders.create')"
          rounded
          :aria-label="t('orders.createAriaLabel')"
          data-testid="order-create-button"
        />
      </router-link>
    </div>
    <div class="grow overflow-auto">
      <Card v-for="order in ordersList" :key="order.id" class="mt-2" data-testid="order-card">
        <template #content>
          <!-- on phones the buttons get their own row: beside a long title they would shrink, wrap and not line up -->
          <div class="flex flex-col sm:flex-row gap-2 sm:justify-between sm:items-center">
            <div>
              {{ `${order.id} ${order.title}` }}
            </div>
            <div class="flex flex-row gap-2 shrink-0 self-end sm:self-auto">
              <router-link :to="getOrderEditPath(order.id)">
                <Button
                  :label="editButtonText"
                  icon="pi pi-pencil"
                  severity="secondary"
                  outlined
                  size="small"
                />
              </router-link>
              <Button
                v-if="userStore.permissions.includes(UserPermissions.ORDERS_CREATE_DELETE)"
                @click="onClickDeleteOrder(order)"
                :label="t('common.delete')"
                icon="pi pi-times"
                severity="danger"
                size="small"
                data-testid="order-delete-button"
              />
            </div>
          </div>
        </template>
      </Card>
      <div class="mt-2 flex justify-center">
        <Button v-if="hasMore" @click="loadMore">{{ t("orders.loadMore") }}</Button>
      </div>
    </div>
  </div>
</template>
