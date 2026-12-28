<script setup lang="ts">
import Button from "primevue/button";
import Dialog from "primevue/dialog";
import FileUpload, {
  type FileUploadRemoveEvent,
  type FileUploadSelectEvent,
} from "primevue/fileupload";
import InputText from "primevue/inputtext";
import Textarea from "primevue/textarea";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { sendDocumentAsEmail } from "@/backendClient";
import useConfirmations from "@/composables/useConfirmations";
import useExclusiveAction from "@/composables/useExclusiveAction";
import useNotifications from "@/composables/useNotifications";
import useUnsavedChanges, { confirmClosingForms } from "@/composables/useUnsavedChanges";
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

const VITE_COMPANY_NAME = import.meta.env.VITE_COMPANY_NAME;
const VITE_COMPANY_STREET_AND_NUMBER = import.meta.env.VITE_COMPANY_STREET_AND_NUMBER;
const VITE_COMPANY_POSTAL_CODE = import.meta.env.VITE_COMPANY_POSTAL_CODE;
const VITE_COMPANY_CITY = import.meta.env.VITE_COMPANY_CITY;
const VITE_COMPANY_PHONE = import.meta.env.VITE_COMPANY_PHONE;
const VITE_COMPANY_MOBILE_PHONE = import.meta.env.VITE_COMPANY_MOBILE_PHONE;
const VITE_COMPANY_EMAIL = import.meta.env.VITE_COMPANY_EMAIL;
const VITE_COMPANY_HOMEPAGE = import.meta.env.VITE_COMPANY_HOMEPAGE;

const props = defineProps<{
  kind: DocumentKind;
  document: OfferDocument | OverdueNoticeDocument | InvoiceDocument | CreditNoteDocument;
}>();

const emit = defineEmits(["hideDialog"]);
async function closeDialog() {
  if (await confirmClosingForms()) emit("hideDialog");
}

const { t } = useI18n();
const confirm = useConfirmations();
const notification = useNotifications();

const files = ref<File[]>([]);
const onSelect = (event: FileUploadSelectEvent) => {
  files.value = event.files;
};

const onRemove = (event: FileUploadRemoveEvent) => {
  files.value = event.files;
};

// The defaults of the email are sent to the client, so they stay German in every language.
let emailKind = "";

if (props.kind === DocumentKind.invoice) {
  emailKind = "die Rechnung";
} else if (props.kind === DocumentKind.offer) {
  emailKind = "das Angebot";
} else if (props.kind === DocumentKind.overdueNotice) {
  emailKind = "die Mahnung";
} else if (props.kind === DocumentKind.creditNote) {
  emailKind = "die Gutschrift";
} else neverFunction(props.kind);

const emailRecipient = ref(props.document.client_email || "");
const emailSubject = ref(`${VITE_COMPANY_NAME} - ${props.kind} - ${props.document.id}`);
const emailAttachmentName = ref(
  `${props.kind}_${getDocumentPdfFilename(
    props.document.id,
    props.kind,
    isZugferdCreditNote(props.document),
  )}`,
);
const now = Date.now();
const showYearEndNotice =
  props.kind === DocumentKind.invoice &&
  now >= Date.parse("2026-11-17T00:00:00+01:00") &&
  now < Date.parse("2026-12-20T00:00:00+01:00");
const yearEndNotice = `🎄 Wichtiger Hinweis zum Gerüstabbau zum Jahresende 🎄

Bitte beachten Sie: Gerüste, die nach dem 07.12.2026 abgemeldet werden, können in diesem Jahr leider nicht mehr abgebaut werden. Der Abbau erfolgt in diesem Fall erst im neuen Jahr.

Wir bitten um entsprechende Berücksichtigung und wünschen Ihnen eine schöne und besinnliche Adventszeit sowie frohe Weihnachten! ✨🎅

❄️ Vielen Dank für Ihr Verständnis! ❄️`;
const emailMessage = ref(`Sehr geehrte Damen und Herren,

anbei erhalten Sie ${emailKind} für Ihr BV: ${props.document.order_title}.

Mit freundlichen Grüßen

${showYearEndNotice ? `${yearEndNotice}\n\n` : ""}${VITE_COMPANY_NAME}

${VITE_COMPANY_STREET_AND_NUMBER}
${VITE_COMPANY_POSTAL_CODE} ${VITE_COMPANY_CITY}

${VITE_COMPANY_EMAIL}
${VITE_COMPANY_HOMEPAGE}


Mobil: ${VITE_COMPANY_MOBILE_PHONE}
Tel.: ${VITE_COMPANY_PHONE}
`);

/** The API rejects empty fields, so name the first one here instead of a generic error. */
function getMissingFieldMessage(): string | undefined {
  const fields = [
    { value: emailRecipient.value, message: t("email.missingRecipient") },
    { value: emailSubject.value, message: t("email.missingSubject") },
    { value: emailMessage.value, message: t("email.missingMessage") },
    { value: emailAttachmentName.value, message: t("email.missingAttachmentName") },
  ];
  return fields.find((field) => !field.value.trim())?.message;
}

async function sendClick() {
  const missingFieldMessage = getMissingFieldMessage();
  if (missingFieldMessage) {
    notification.showNotification(missingFieldMessage, "error");
    return;
  }

  const confirmationResult = await confirm.showConfirmation(t("email.sendConfirmation"));
  if (!confirmationResult) return;

  await sendEmail();
}

// only the sending, so that the button is not shown as loading during the confirmation
const { isRunning: isSending, run: sendEmail } = useExclusiveAction(sendDocument);

const { markSaved } = useUnsavedChanges({
  getValues: () => ({
    recipient: emailRecipient.value,
    subject: emailSubject.value,
    message: emailMessage.value,
    attachmentName: emailAttachmentName.value,
    files: files.value.map((file) => file.name),
  }),
  isSaving: isSending,
});

async function sendDocument() {
  try {
    await sendDocumentAsEmail(
      {
        kind: props.kind,
        id: props.document.id,
        recipient: emailRecipient.value,
        message: emailMessage.value,
        subject: emailSubject.value,
        attachmentName: emailAttachmentName.value,
      },
      files.value,
    );
  } catch (error) {
    notification.showNotification(
      getEInvoiceValidationMessage(error) || t("email.sendFailed"),
      "error",
    );
    return;
  }

  markSaved();
  notification.showNotification(t("email.sent"));
  emit("hideDialog");
}
</script>

<template>
  <Dialog
    visible
    class="w-4/5"
    modal
    :header="t('email.dialogHeader')"
    @update:visible="closeDialog"
  >
    <div class="flex flex-col gap-2">
      <label for="recipient">{{ t("email.recipient") }}</label>
      <InputText id="recipient" v-model="emailRecipient" />
    </div>
    <div class="flex flex-col gap-2 mt-2">
      <label for="subject">{{ t("email.subject") }}</label>
      <InputText id="subject" v-model="emailSubject" />
    </div>
    <div class="flex flex-col gap-2 mt-2">
      <label for="message">{{ t("email.message") }}</label>
      <Textarea class="leading-none" v-model="emailMessage" autoResize />
    </div>
    <div class="flex flex-col gap-2 mt-2">
      <label for="attachment">{{ t("email.attachmentName") }}</label>
      <InputText id="attachment" v-model="emailAttachmentName" />
    </div>
    <div class="my-2">
      <FileUpload
        name="file"
        :showCancelButton="false"
        :showUploadButton="false"
        customUpload
        multiple
        :chooseLabel="t('email.addAttachment')"
        :pt="{
          pcFileBadge: { root: { style: { display: 'none' } } },
        }"
        @select="onSelect"
        @remove="onRemove"
      />
    </div>
    <div class="mt-3 flex justify-end gap-2">
      <Button
        type="button"
        :label="t('common.cancel')"
        severity="secondary"
        @click="closeDialog"
      ></Button>
      <Button
        type="button"
        :label="t('common.send')"
        :loading="isSending"
        @click="sendClick"
      ></Button>
    </div>
  </Dialog>
</template>
