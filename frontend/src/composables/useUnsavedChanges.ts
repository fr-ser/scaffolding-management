import { type Ref, computed, onUnmounted, ref, watch } from "vue";

import useConfirmations from "@/composables/useConfirmations";
import type useDraft from "@/composables/useDraft";
import { formatDateToIsoString } from "@/helpers/utils";
import { i18n } from "@/i18n";

interface OpenForm {
  hasUnsavedChanges: () => boolean;
  /** Whether nothing is lost when the form is left without a question, as its values are a draft. */
  isKeptAsDraft: () => boolean;
  discard: () => void;
  ask: () => Promise<boolean>;
}

/** The forms of the current page: an order shows several of them. */
const openForms = new Set<OpenForm>();
let pendingQuestion: Promise<boolean> | undefined;

/** Asks one question for all given forms; confirming it discards their changes and drafts. */
async function confirmDiscarding(forms: OpenForm[]): Promise<boolean> {
  if (forms.length === 0) return true;

  // Closing again while the question is open (e.g. the Escape key, which a dialog below it gets too) is the same question.
  pendingQuestion ??= forms[0].ask().finally(() => (pendingQuestion = undefined));
  const isConfirmed = await pendingQuestion;
  if (isConfirmed) forms.forEach((form) => form.discard());
  return isConfirmed;
}

function getUnsavedForms() {
  return [...openForms].filter((form) => form.hasUnsavedChanges());
}

/** For the buttons that close the forms of the page: returns whether they may be closed. */
export function confirmClosingForms(): Promise<boolean> {
  return confirmDiscarding(getUnsavedForms());
}

/**
 * For every other way to leave the page within the app (back button, navigation): returns whether it may be left.
 * New entries that are kept as a draft need no question.
 */
export async function confirmLeavingPage(): Promise<boolean> {
  const unsavedForms = getUnsavedForms();
  if (unsavedForms.every((form) => form.isKeptAsDraft())) return true;
  return confirmDiscarding(unsavedForms);
}

/** Forgets all changes without a question, e.g. after the edited entry was deleted. */
export function discardOpenForms() {
  openForms.forEach((form) => form.discard());
}

/** The values in a comparable form: a cleared field equals one that was never filled, dates have no time. */
function normalize(value: unknown): unknown {
  if (value === "" || value === null) return undefined;
  if (value instanceof Date) return formatDateToIsoString(value);
  if (Array.isArray(value)) return value.map(normalize);
  if (typeof value === "object") {
    const entries = Object.entries(value as object).sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(entries.map(([key, entry]) => [key, normalize(entry)]));
  }
  return value;
}

/**
 * Tracks whether a form has values that are not saved, and warns before they get lost.
 * The values at the time of the call count as saved: call `markSaved` once a loaded entry is filled in.
 */
export default function useUnsavedChanges(options: {
  /** Only what the user edits, without e.g. loaded options. */
  getValues: () => object;
  isSaving: Ref<boolean>;
  /** False while the entry is loading, and for users who may not save. */
  isTracked?: () => boolean;
  draft?: Pick<ReturnType<typeof useDraft>, "isKept" | "finish">;
}) {
  const confirm = useConfirmations();
  const { t } = i18n.global;

  const currentValues = computed(() => JSON.stringify(normalize(options.getValues())));
  const savedValues = ref(currentValues.value);
  const isDiscarded = ref(false);

  const hasUnsavedChanges = computed(
    () =>
      !isDiscarded.value &&
      !options.isSaving.value &&
      (options.isTracked?.() ?? true) &&
      currentValues.value !== savedValues.value,
  );

  // what the user changes while the request is running is not part of it
  let valuesBeingSaved = "";
  watch(
    options.isSaving,
    (isSaving) => {
      if (isSaving) valuesBeingSaved = currentValues.value;
    },
    { flush: "sync" },
  );

  /** To call after a successful save, and after the values of a saved entry were filled in. */
  function markSaved() {
    savedValues.value = options.isSaving.value ? valuesBeingSaved : currentValues.value;
    options.draft?.finish();
  }

  const form: OpenForm = {
    hasUnsavedChanges: () => hasUnsavedChanges.value,
    isKeptAsDraft: () => options.draft?.isKept() ?? false,
    discard() {
      isDiscarded.value = true;
      options.draft?.finish();
    },
    ask: () =>
      confirm.showConfirmation(t("unsavedChanges.message"), {
        header: t("unsavedChanges.header"),
        rejectLabel: t("unsavedChanges.keepEditing"),
        acceptLabel: t("unsavedChanges.closeWithoutSaving"),
        isDestructive: true,
      }),
  };
  openForms.add(form);

  // Only registered while it is needed, as browsers may keep a page with this listener out of their back/forward cache.
  function warnBeforeUnload(event: BeforeUnloadEvent) {
    event.preventDefault();
  }
  watch(
    hasUnsavedChanges,
    (isUnsaved) => {
      if (isUnsaved) window.addEventListener("beforeunload", warnBeforeUnload);
      else window.removeEventListener("beforeunload", warnBeforeUnload);
    },
    { flush: "sync" },
  );

  onUnmounted(() => {
    openForms.delete(form);
    window.removeEventListener("beforeunload", warnBeforeUnload);
  });

  /** Whether another form of the page (e.g. a sub-order) has unsaved changes. */
  function hasOtherUnsavedForms() {
    return getUnsavedForms().some((otherForm) => otherForm !== form);
  }

  return { hasUnsavedChanges, hasOtherUnsavedForms, markSaved };
}
