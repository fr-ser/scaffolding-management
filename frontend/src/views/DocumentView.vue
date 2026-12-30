<script setup lang="ts">
import { saveAs } from "file-saver";
import Button from "primevue/button";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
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
import { getDocumentListPath, getOrderEditPath, getReturnPath } from "@/helpers/routes";

const { t } = useI18n();
const notification = useNotifications();

const route = useRoute();
const documentId = route.params.id as string;
const kind = route.params.kind as DocumentKind;

const result = ref<OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument>();
const listPath = getReturnPath(getDocumentListPath());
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
  notification.showNotification(t("documents.pdfCreating"));
  try {
    const response = await getDocumentPdf([{ kind, id: documentId }]);
    saveAs(response, getDocumentPdfFilename(documentId, kind, isZugferdCreditNote(result.value)));
  } catch (error) {
    notification.showNotification(
      getEInvoiceValidationMessage(error) || t("documents.pdfFailed"),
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
    <div class="flex flex-row justify-between items-start gap-2 mb-2">
      <router-link :to="listPath">
        <Button icon="pi pi-arrow-left" size="small" severity="secondary" text raised />
      </router-link>
      <!-- on phones the buttons wrap onto a second row: wrapped labels gave them different heights -->
      <div class="flex flex-wrap justify-end gap-2 whitespace-nowrap">
        <Button
          :label="isEInvoice ? t('documents.saveEInvoice') : t('documents.savePdf')"
          severity="info"
          text
          raised
          @click="onClickSavePdf"
        />
        <router-link :to="getOrderEditPath(result?.order_id as string)">
          <Button :label="t('documents.showOrder')" severity="info" text raised />
        </router-link>
        <Button
          :label="t('documents.sendEmail')"
          severity="info"
          text
          raised
          @click="isEmailDialogVisible = true"
        />
      </div>
    </div>
    <!-- the preview of the document stays German in every language, like its PDF -->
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
