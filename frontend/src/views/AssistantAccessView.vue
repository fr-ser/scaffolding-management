<script setup lang="ts">
import axios from "axios";
import Button from "primevue/button";
import Message from "primevue/message";
import RadioButton from "primevue/radiobutton";
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";

import { allowAssistantAccess, getAssistantAccessRequest } from "@/backendClient";
import useExclusiveAction from "@/composables/useExclusiveAction";
import type { AssistantAccessRequest } from "@/global/types/backendTypes";

// Asks the user whether an AI assistant may read the data and whether it may also change them. Assistants open this page when a user connects them.

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const { t } = useI18n();
const route = useRoute();

const request = ref<AssistantAccessRequest>();
const errorMessage = ref<string>();
const canWrite = ref(false);

function showError(error: unknown) {
  request.value = undefined;
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  if (status === 400) errorMessage.value = t("assistantAccess.invalid");
  else if (status === 403) errorMessage.value = t("assistantAccess.notAllowed");
  else if (status === 404) errorMessage.value = t("assistants.turnedOff");
  else errorMessage.value = t("common.unexpectedError", { error: String(error) });
}

onMounted(async () => {
  try {
    request.value = await getAssistantAccessRequest(route.query);
  } catch (error) {
    showError(error);
  }
});

const { isRunning: isAllowing, run: allow } = useExclusiveAction(async () => {
  try {
    const redirectTo = await allowAssistantAccess(route.query, canWrite.value);
    window.location.assign(redirectTo);
  } catch (error) {
    showError(error);
  }
});
</script>

<template>
  <div class="max-w-lg mx-auto flex flex-col gap-3 wrap-anywhere">
    <h1 class="text-xl font-bold">{{ t("assistantAccess.title") }}</h1>
    <Message v-if="errorMessage" severity="error" :closable="false" data-testid="access-error">
      {{ errorMessage }}
    </Message>
    <template v-else-if="request">
      <p>{{ t("assistantAccess.request", { name: request.clientName }) }}</p>
      <p class="flex gap-2 items-baseline">
        <i class="pi pi-user" aria-hidden="true"></i>
        <span>{{ t("assistantAccess.login", { userName: request.userName }) }}</span>
      </p>
      <fieldset class="flex flex-col gap-2">
        <legend class="mb-2">{{ t("assistantAccess.accessLabel") }}</legend>
        <div class="flex gap-2 items-center">
          <RadioButton v-model="canWrite" inputId="access-read" name="access" :value="false" />
          <label for="access-read" class="cursor-pointer">{{
            t("assistantAccess.accessRead")
          }}</label>
        </div>
        <div class="flex gap-2 items-center">
          <RadioButton v-model="canWrite" inputId="access-write" name="access" :value="true" />
          <label for="access-write" class="cursor-pointer">{{
            t("assistantAccess.accessWrite")
          }}</label>
        </div>
      </fieldset>
      <ul class="flex flex-col gap-2">
        <li class="flex gap-2 items-baseline">
          <i class="pi pi-check text-green-600" aria-hidden="true"></i>
          <span>{{ t("assistantAccess.canRead") }}</span>
        </li>
        <li v-if="canWrite" class="flex gap-2 items-baseline">
          <i class="pi pi-check text-green-600" aria-hidden="true"></i>
          <span>{{ t("assistantAccess.canWrite") }}</span>
        </li>
        <li v-if="canWrite" class="flex gap-2 items-baseline">
          <i class="pi pi-check text-green-600" aria-hidden="true"></i>
          <span>{{ t("assistantAccess.canIssue") }}</span>
        </li>
        <li class="flex gap-2 items-baseline">
          <i class="pi pi-ban text-gray-500" aria-hidden="true"></i>
          <span>{{
            canWrite ? t("assistantAccess.cannotDelete") : t("assistantAccess.cannotChange")
          }}</span>
        </li>
      </ul>
      <!-- no Message: it slides in, so the buttons would be there before the warning and then move -->
      <p class="rounded border border-amber-300 bg-amber-50 text-amber-900 p-3">
        {{
          LOCAL_HOSTS.includes(request.redirectHost)
            ? t("assistantAccess.recipientLocal")
            : t("assistantAccess.recipient", { host: request.redirectHost })
        }}
      </p>
      <div class="flex flex-wrap justify-end gap-2">
        <Button as="a" :href="request.cancelUrl" :label="t('common.cancel')" severity="secondary" />
        <Button :label="t('assistantAccess.allow')" :loading="isAllowing" @click="allow" />
      </div>
    </template>
  </div>
</template>
