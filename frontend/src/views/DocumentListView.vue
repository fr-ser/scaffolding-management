<script setup lang="ts">
import { saveAs } from "file-saver";
import Button from "primevue/button";
import Card from "primevue/card";
import Checkbox from "primevue/checkbox";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import InputText from "primevue/inputtext";
import { onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { deleteDocument, getDocumentPdf, getDocuments, isAppErrorCode } from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import usePaginatedList from "@/composables/usePaginatedList";
import { getDocumentPdfFilename, isZugferdCreditNote } from "@/global/documentFilename";
import { formatIsoDateString, formatNumber } from "@/global/helpers";
import { type DocumentListEntry, ErrorCode } from "@/global/types/backendTypes";
import {
  type AnyDocument,
  getDocumentClientName,
  getDocumentDate,
  getDocumentType,
} from "@/helpers/documents";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { getDocumentViewPath } from "@/helpers/routes";
import { getEnumLabel } from "@/i18n/enums";

const { t } = useI18n();
const confirm = useConfirmations();
const notifications = useNotifications();

const {
  items: documentsList,
  search,
  hasMore,
  load,
  loadMore,
} = usePaginatedList(getDocuments, { isKeptInUrl: true });
const documentSelection = ref<string[]>([]);
const areAllDocumentsSelected = ref(false);

function getDocumentTypeById(id: string) {
  for (const document of documentsList.value) {
    if (document.id === id) return getDocumentType(document);
  }
  throw new Error(`No document found for ID: ${id}`);
}

function getDocumentDetails(document: DocumentListEntry) {
  return [
    getDocumentClientName(document),
    formatIsoDateString(getDocumentDate(document)),
    formatNumber(document.gross_amount, { currency: true }),
  ]
    .filter(Boolean)
    .join(" · ");
}

async function removeDocument(doc: AnyDocument) {
  const confirmationResult = await confirm.showConfirmation(t("documents.deleteConfirmation"));
  if (!confirmationResult) return;

  try {
    const kind = getDocumentType(doc);
    await deleteDocument(doc.id, kind);
    load();
    notifications.showNotification(t("documents.deleted"));
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_OVERDUE_NOTICE)) {
      notifications.showNotification(t("documents.deleteHasOverdueNotice"), "error");
    } else if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_CREDIT_NOTE_DOCUMENT)) {
      notifications.showNotification(t("documents.deleteHasCreditNote"), "error");
    } else {
      notifications.showNotification(t("documents.deleteFailed"), "error");
    }
  }
}

watch(areAllDocumentsSelected, (currentValue) => {
  if (currentValue === true) {
    documentSelection.value = documentsList.value.map((document) => document.id);
  } else {
    documentSelection.value = [];
  }
});

async function onClickCreatePdf() {
  const confirmationResult = await confirm.showConfirmation(
    `${t("documents.createPdfConfirmation", { ids: documentSelection.value.join(", ") })}${
      documentSelection.value.length > 1 ? `\n${t("documents.collectivePdfNote")}` : ""
    }`,
  );
  if (!confirmationResult) return;
  const selectedValuesArray = documentSelection.value.map(function (id) {
    return { kind: getDocumentTypeById(id), id };
  });
  try {
    const response = await getDocumentPdf(selectedValuesArray);
    notifications.showNotification(t("documents.pdfCreated"));
    const fileName =
      selectedValuesArray.length > 1
        ? "Dokumente.pdf"
        : getDocumentPdfFilename(
            selectedValuesArray[0].id,
            selectedValuesArray[0].kind,
            documentsList.value.some(
              (doc) => doc.id === selectedValuesArray[0].id && isZugferdCreditNote(doc),
            ),
          );
    saveAs(response, fileName);
  } catch (error) {
    notifications.showNotification(
      getEInvoiceValidationMessage(error) || t("documents.pdfFailed"),
      "error",
    );
  }
}

onMounted(load);
</script>

<template>
  <div class="flex flex-col overflow-hidden h-full">
    <div class="flex w-full gap-x-3 sm:gap-x-6 mb-3 items-center">
      <Checkbox class="mx-5" v-model="areAllDocumentsSelected" :binary="true" />

      <IconField class="grow min-w-0">
        <InputIcon class="pi pi-search" />
        <InputText
          v-model="search"
          :placeholder="t('documents.searchPlaceholder')"
          class="pl-10 w-full"
        />
      </IconField>
      <Button
        @click="onClickCreatePdf"
        class="shrink-0"
        type="button"
        :label="t('documents.savePdf')"
        :disabled="documentSelection.length === 0"
      />
    </div>
    <div class="grow overflow-auto">
      <Card
        class="mt-2"
        v-for="document in documentsList"
        :key="document.id"
        data-testid="document-card"
      >
        <template #content>
          <!-- on phones the buttons get their own row: beside a long title they would shrink, wrap and not line up -->
          <div class="flex flex-col sm:flex-row gap-2 sm:justify-between sm:items-center">
            <!-- a title that wraps stays beside the checkbox -->
            <div class="flex items-center">
              <Checkbox class="mr-5 shrink-0" v-model="documentSelection" :value="document.id" />
              <div class="min-w-0 wrap-anywhere">
                <div>
                  {{ getEnumLabel("documentKind", getDocumentType(document)) }} -
                  {{ document.id }} - {{ document.order_title }}
                </div>
                <div class="text-sm text-slate-600">
                  {{ getDocumentDetails(document) }}
                </div>
              </div>
            </div>
            <div class="flex flex-row gap-2 shrink-0 self-end sm:self-auto">
              <div>
                <router-link :to="getDocumentViewPath(getDocumentType(document), document.id)">
                  <Button
                    :label="t('common.view')"
                    icon="pi pi-search"
                    severity="secondary"
                    outlined
                    size="small"
                  ></Button>
                </router-link>
              </div>
              <Button
                @click="removeDocument(document)"
                :label="t('common.delete')"
                icon="pi pi-times"
                severity="danger"
                size="small"
              ></Button>
            </div>
          </div>
        </template>
      </Card>
      <div class="mt-2 flex justify-center">
        <Button v-if="hasMore" @click="loadMore">{{ t("documents.loadMore") }}</Button>
      </div>
    </div>
  </div>
</template>
