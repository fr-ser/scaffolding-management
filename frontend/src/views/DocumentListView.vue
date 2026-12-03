<script setup lang="ts">
import { saveAs } from "file-saver";
import Button from "primevue/button";
import Card from "primevue/card";
import Checkbox from "primevue/checkbox";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import InputText from "primevue/inputtext";
import { onMounted, ref, watch } from "vue";

import { deleteDocument, getDocumentPdf, getDocuments, isAppErrorCode } from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useNotifications from "@/composables/useNotifications";
import { getDocumentPdfFilename, isZugferdCreditNote } from "@/global/documentFilename";
import { neverFunction } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import { ErrorCode } from "@/global/types/backendTypes";
import type {
  CreditNoteDocument,
  InvoiceDocument,
  OfferDocument,
  OverdueNoticeDocument,
} from "@/global/types/entities";
import { getEInvoiceValidationMessage } from "@/helpers/eInvoiceValidation";
import { getDocumentViewPath } from "@/helpers/routes";
import { debounce } from "@/helpers/utils";

const confirm = useConfirmations();
const notifications = useNotifications();

const documentsList = ref<
  (InvoiceDocument | OfferDocument | OverdueNoticeDocument | CreditNoteDocument)[]
>([]);
const documentSelection = ref<string[]>([]);
const areAllDocumentsSelected = ref(false);

const search = ref("");
const paginationStep = 20;
const take = ref(paginationStep);
const hasMore = ref(false);

async function loadData() {
  const response = await getDocuments({ search: search.value, take: take.value });
  documentsList.value = response.data;
  hasMore.value = response.data.length !== response.totalCount;
}

async function loadMore() {
  take.value += paginationStep;
  await loadData();
}

function getDocumentType(
  doc: OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument,
) {
  if ("offer_id" in doc) {
    return DocumentKind.offer;
  } else if ("overdue_notice_id" in doc) {
    return DocumentKind.overdueNotice;
  } else if ("invoice_id" in doc) {
    return DocumentKind.invoice;
  } else if ("credit_note_id" in doc) {
    return DocumentKind.creditNote;
  } else return neverFunction(doc);
}

function getDocumentTypeById(id: string) {
  for (const document of documentsList.value) {
    if (document.id === id) return getDocumentType(document);
  }
  throw new Error(`No document found for ID: ${id}`);
}

async function removeDocument(
  doc: OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument,
) {
  const confirmationResult = await confirm.showConfirmation(
    "Sind Sie sicher, dass Sie das Dokument löschen möchten?",
  );
  if (!confirmationResult) return;

  try {
    const kind = getDocumentType(doc);
    await deleteDocument(doc.id, kind);
    loadData();
    notifications.showNotification("Das Dokument wurde gelöscht");
  } catch (error) {
    if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_OVERDUE_NOTICE)) {
      notifications.showNotification(
        "Es existiert noch eine Mahnung für dieses Rechnungsdokument. Diese muss zuerst gelöscht werden.",
        "error",
      );
    } else if (isAppErrorCode(error, ErrorCode.FK_CONSTRAINT_CREDIT_NOTE_DOCUMENT)) {
      notifications.showNotification(
        "Es existiert noch ein Gutschriftsdokument, das dieses Rechnungsdokument referenziert. Dieses muss zuerst gelöscht werden.",
        "error",
      );
    } else {
      notifications.showNotification("Das Dokument konnte nicht gelöscht werden.", "error");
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
    `Wollen Sie für die folgenden Dokumente eine PDF-Datei erstellen: ${documentSelection.value.join(", ")}?${
      documentSelection.value.length > 1
        ? "\nSammel-PDFs sind reine Druckansichten und keine E-Rechnungen."
        : ""
    }`,
  );
  if (!confirmationResult) return;
  const selectedValuesArray = documentSelection.value.map(function (id) {
    return { kind: getDocumentTypeById(id), id };
  });
  try {
    const response = await getDocumentPdf(selectedValuesArray);
    notifications.showNotification("Ein PDF-Dokument wurde erstellt");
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
      getEInvoiceValidationMessage(error) || "Das PDF konnte nicht erstellt werden.",
      "error",
    );
  }
}

watch(search, debounce(loadData, 250));

onMounted(async () => {
  loadData();
});
</script>

<template>
  <div class="flex flex-col overflow-hidden h-full">
    <div class="flex w-full gap-x-6 mb-3 items-center">
      <Checkbox class="mx-5" v-model="areAllDocumentsSelected" :binary="true" />

      <IconField class="grow">
        <InputIcon class="pi pi-search" />
        <InputText v-model="search" placeholder="Suche" class="pl-10 w-full" />
      </IconField>
      <Button
        @click="onClickCreatePdf"
        type="button"
        label="PDF speichern"
        :disabled="documentSelection.length === 0"
      />
    </div>
    <div class="grow overflow-auto">
      <Card class="mt-2" v-for="document in documentsList" :key="document.id">
        <template #content>
          <div class="flex gap-2 flex-row justify-between items-center">
            <div>
              <Checkbox class="mr-5" v-model="documentSelection" :value="document.id" />
              {{ getDocumentType(document) }} - {{ document.id }} - {{ document.order_title }}
            </div>
            <div class="flex flex-row flex-wrap gap-2">
              <div>
                <router-link :to="getDocumentViewPath(getDocumentType(document), document.id)">
                  <Button
                    label="Anschauen"
                    icon="pi pi-search"
                    severity="secondary"
                    outlined
                    size="small"
                  ></Button>
                </router-link>
              </div>
              <Button
                @click="removeDocument(document)"
                label="Löschen"
                icon="pi pi-times"
                severity="danger"
                size="small"
              ></Button>
            </div>
          </div>
        </template>
      </Card>
      <div class="mt-2 flex justify-center">
        <Button v-if="hasMore" @click="loadMore">Weitere Dokumente laden</Button>
      </div>
    </div>
  </div>
</template>
