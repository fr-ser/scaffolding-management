<script setup lang="ts">
import Button from "primevue/button";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import DraftBanner from "@/components/common/DraftBanner.vue";
import CreateDocumentButton from "@/components/orders/CreateDocumentButton.vue";
import type useSubOrderForm from "@/composables/useSubOrderForm";
import { subOrderMessages } from "@/composables/useSubOrderForm";
import { UserPermissions } from "@/global/types/backendTypes";
import { useUserStore } from "@/store";

const props = defineProps<{ form: ReturnType<typeof useSubOrderForm> }>();

const { t } = useI18n();
const userStore = useUserStore();
const mayEdit = computed(() => userStore.permissions.includes(UserPermissions.SUB_ORDERS_EDIT));
const messages = subOrderMessages[props.form.kind];
const savedSubOrder = computed(() => props.form.savedSubOrder.value);
</script>

<template>
  <DraftBanner :draft="form.draft" />
  <div class="flex flex-row flex-wrap gap-y-2 gap-x-8 sm:justify-end">
    <CreateDocumentButton
      v-if="savedSubOrder && userStore.permissions.includes(UserPermissions.DOCUMENTS_EDIT)"
      :kind="form.kind"
      :id="savedSubOrder.id"
      :has-existing-document="Boolean(savedSubOrder.documents?.length)"
      @created="form.onIssued"
    />
    <div class="grow" />
    <Button
      v-if="savedSubOrder && mayEdit"
      @click="form.remove"
      :label="t(`${messages}.delete`)"
      severity="danger"
      text
      raised
    />
    <Button
      v-if="mayEdit"
      @click="form.save"
      :loading="form.isSaving.value"
      :label="t(`${messages}.save`)"
      text
      raised
    />
  </div>
</template>
