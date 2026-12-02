<script setup lang="ts">
import { saveAs } from "file-saver";
import Button from "primevue/button";
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";

import {
  getCreditNoteDocument,
  getDocumentPdf,
  getInvoiceDocument,
  getOfferDocument,
  getOverdueNoticeDocument,
} from "@/backendClient";
import DocumentArticleTable from "@/components/documents/DocumentArticleTable.vue";
import DocumentEmail from "@/components/documents/DocumentEmail.vue";
import DocumentFooter from "@/components/documents/DocumentFooter.vue";
import DocumentInvoiceItemTable from "@/components/documents/DocumentInvoiceItemTable.vue";
import DocumentText from "@/components/documents/DocumentText.vue";
import DocumentTitle from "@/components/documents/DocumentTitle.vue";
import useNotifications from "@/composables/useNotifications";
import { getDocumentPdfFilename, isZugferdCreditNote } from "@/global/documentFilename";
import { neverFunction } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import type {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/global/types/entities";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { getDocumentListPath, getOrderEditPath } from "@/helpers/routes";

const notification = useNotifications();

const route = useRoute();
const documentId = route.params.id as string;
const kind = route.params.kind as DocumentKind;

const result = ref<OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument>();
const isEmailDialogVisible = ref(false);
const isEInvoice = computed(
  () =>
    kind === DocumentKind.invoice ||
    (kind === DocumentKind.creditNote && isZugferdCreditNote(result.value)),
);

async function getDocument() {
  if (kind === DocumentKind.offer) {
    result.value = await getOfferDocument(documentId);
    return result;
  } else if (kind === DocumentKind.invoice) {
    result.value = await getInvoiceDocument(documentId);
    return result;
  } else if (kind === DocumentKind.overdueNotice) {
    result.value = await getOverdueNoticeDocument(documentId);
    return result;
  } else if (kind === DocumentKind.creditNote) {
    result.value = await getCreditNoteDocument(documentId);
    return result;
  } else neverFunction(kind);
}

async function onClickSavePdf() {
  const documentId = route.params.id as string;
  notification.showNotification("Ein PDF-Dokument wird erstellt...");
  try {
    const response = await getDocumentPdf([{ kind, id: documentId }]);
    saveAs(response, getDocumentPdfFilename(documentId, kind, isZugferdCreditNote(result.value)));
  } catch (error) {
    notification.showNotification(
      getEInvoiceValidationMessage(error) || "Das PDF konnte nicht erstellt werden.",
      "error",
    );
  }
}

onMounted(async () => {
  await getDocument();
});
</script>

<template>
  <div class="">
    <div class="flex flex-row justify-between mb-2">
      <router-link :to="getDocumentListPath()">
        <Button icon="pi pi-arrow-left" size="small" severity="secondary" text raised />
      </router-link>
      <div class="flex gap-x-2">
        <Button
          :label="isEInvoice ? 'E-Rechnung speichern' : 'PDF speichern'"
          severity="info"
          text
          raised
          @click="onClickSavePdf"
        />
        <router-link :to="getOrderEditPath(result?.order_id as string)">
          <Button label="Auftrag anzeigen" severity="info" text raised />
        </router-link>
        <Button
          label="E-Mail-Versand"
          severity="info"
          text
          raised
          @click="isEmailDialogVisible = true"
        />
      </div>
    </div>
    <div
      v-if="result"
      class="min-h-297 w-[60rem] px-[4rem] ml-auto mr-auto py-5 border-solid border-2 border-slate-500 box-border"
    >
      <DocumentTitle :result="result" :kind="kind" />
      <DocumentInvoiceItemTable
        v-if="kind === DocumentKind.overdueNotice"
        :document="result as OverdueNoticeDocument"
      />
      <!-- TypeScript union type | in binding is falsely detected as Vue 2 filter syntax -->
      <!-- eslint-disable vue/no-deprecated-filter -->
      <DocumentArticleTable
        v-else
        :document="result as InvoiceDocument | OfferDocument | CreditNoteDocument"
        :kind="kind as DocumentKind.invoice | DocumentKind.offer | DocumentKind.creditNote"
      />
      <!-- eslint-enable vue/no-deprecated-filter -->
      <DocumentText :result="result" :kind="kind" />
      <DocumentFooter />
    </div>
    <DocumentEmail
      v-if="isEmailDialogVisible && result"
      :kind="kind"
      :document="result"
      @hide-dialog="isEmailDialogVisible = false"
    />
  </div>
</template>
