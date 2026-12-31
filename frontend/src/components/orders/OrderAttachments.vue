<script setup lang="ts">
import Button from "primevue/button";
import Card from "primevue/card";
import Dialog from "primevue/dialog";
import FileUpload, { type FileUploadUploadEvent } from "primevue/fileupload";
import Message from "primevue/message";
import ProgressSpinner from "primevue/progressspinner";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { deleteOrderAttachment, getOrderAttachments } from "@/backendClient";
import useConfirmation from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import { type DropboxFile, UserPermissions } from "@/global/types/backendTypes";
import { useUserStore } from "@/store";

const props = defineProps<{
  orderId: string;
}>();

const { t } = useI18n();
const userStore = useUserStore();
const notification = useNotifications();
const confirm = useConfirmation();

const isModalVisible = ref(false);
const isFileBeingUploaded = ref(false);
const areAttachmentsLoaded = ref(false);
const attachments = ref<DropboxFile[]>([]);

async function showAttachments() {
  isModalVisible.value = true;
  if (areAttachmentsLoaded.value) return;

  attachments.value = await getOrderAttachments(props.orderId);
  areAttachmentsLoaded.value = true;
}

function onUpload(event: FileUploadUploadEvent) {
  isFileBeingUploaded.value = false;
  notification.showNotification(t("orders.attachments.uploaded"), "success");
  if (areAttachmentsLoaded.value) {
    const response = JSON.parse(event.xhr.response) as DropboxFile;
    attachments.value.push(response);
  }
}

async function onDeleteClick(fileName: string) {
  const confirmationResult = await confirm.showConfirmation(
    t("orders.attachments.deleteConfirmation", { fileName }),
  );
  if (!confirmationResult) return;

  try {
    await deleteOrderAttachment(props.orderId, fileName);
    notification.showNotification(t("orders.attachments.deleted", { fileName }));
    attachments.value = attachments.value.filter((file) => file.name !== fileName);
  } catch {
    notification.showNotification(t("orders.attachments.deleteFailed"), "error");
  }
}
</script>

<template>
  <div class="font-bold my-2">{{ t("orders.attachments.title") }}</div>
  <div class="flex flex-row flex-wrap items-center gap-4">
    <Button
      :label="t('orders.attachments.show')"
      severity="secondary"
      outlined
      size="small"
      @click="showAttachments"
    />
    <div
      v-if="userStore.permissions.includes(UserPermissions.ATTACHMENTS_EDIT)"
      class="flex flex-row"
    >
      <FileUpload
        mode="basic"
        name="file"
        :url="`/api/orders/${props.orderId}/attachments`"
        accept="image/*"
        @before-upload="isFileBeingUploaded = true"
        @upload="onUpload"
        :chooseLabel="t('orders.attachments.add')"
      />
      <ProgressSpinner v-if="isFileBeingUploaded" style="height: 40px" />
    </div>
  </div>
  <!-- without a width the dialog grows with a long file name and gets wider than a phone screen -->
  <Dialog
    class="w-full sm:w-4/6"
    v-model:visible="isModalVisible"
    :header="t('orders.attachments.title')"
  >
    <div v-if="!areAttachmentsLoaded" class="flex justify-center">
      <ProgressSpinner />
    </div>
    <Message v-else-if="attachments.length === 0" severity="info">{{
      t("orders.attachments.none")
    }}</Message>
    <div v-else>
      <Card v-for="attachment in attachments" :key="attachment.name" pt:content:class="py-0">
        <template #content>
          <div class="flex flex-row items-center justify-between gap-2">
            <!-- file names often have no space to break the line at -->
            <span class="min-w-0 wrap-anywhere">
              {{ attachment.name }}
            </span>
            <span class="flex gap-2 shrink-0">
              <a :href="attachment.link" target="_blank" rel="noopener">
                <Button
                  icon="pi pi-download"
                  :aria-label="t('orders.attachments.download')"
                  size="small"
                />
              </a>
              <Button
                v-if="userStore.permissions.includes(UserPermissions.ATTACHMENTS_EDIT)"
                icon="pi pi-trash"
                :aria-label="t('common.delete')"
                size="small"
                @click="onDeleteClick(attachment.name)"
              />
            </span>
          </div>
        </template>
      </Card>
    </div>
  </Dialog>
</template>
