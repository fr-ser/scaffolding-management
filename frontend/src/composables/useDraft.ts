import { computed, onUnmounted, ref, shallowRef, watch } from "vue";

import {
  type Draft,
  type DraftType,
  parseFormValues,
  readDraft,
  removeDraft,
  serializeFormValues,
  writeDraft,
} from "@/helpers/draftStorage";
import { useUserStore } from "@/store";

/** Nobody who types right after opening the form overwrites an older draft before seeing its banner. */
export const DRAFT_PROTECTION_MS = 5000;

/** Whether a stored value can be filled into a field, which a draft of an older app version may not. */
function isCompatible(initialValue: unknown, storedValue: unknown) {
  if (storedValue === undefined) return false;
  if (Array.isArray(initialValue) || Array.isArray(storedValue)) {
    return Array.isArray(initialValue) && Array.isArray(storedValue);
  }
  if (initialValue === undefined || initialValue === null || storedValue === null) return true;
  return (
    typeof initialValue === typeof storedValue &&
    initialValue instanceof Date === storedValue instanceof Date
  );
}

/**
 * Keeps the values of a new entry in the browser until it is created, one draft per type and user.
 * The form shows `availableDraft` in a `DraftBanner`.
 */
export default function useDraft<T extends object>(options: {
  type: DraftType;
  /** For the types that belong to an order: only the same order shows the draft. */
  orderId?: string;
  /** False for an existing entry, and once the new one was created. */
  isNew: () => boolean;
  mayCreate: () => boolean;
  /** False while the form still loads. */
  isReady?: () => boolean;
  /** The values to store, with every field that `restore` fills. */
  getValues: () => T;
  /** Whether the values are worth a draft: prefilled values or a selected reference are not. */
  hasContent: (values: T) => boolean;
  getLabel: (values: T) => string;
  /** Fills the form. */
  restore: (values: T) => void | Promise<void>;
}) {
  const userStore = useUserStore();

  const fields = Object.keys(options.getValues());
  const initialValues = serializeFormValues(options.getValues());
  // A form that opened with an existing entry never gets a draft, even if the route already points to a new one.
  const startedAsNew = options.isNew();

  /** An older draft that is neither continued nor overwritten yet. */
  const availableDraft = shallowRef<Draft>();
  const isRestoring = ref(false);
  const isFinished = ref(false);
  /** Identifies the draft in the storage as the one of this form. */
  let ownSavedAt: number | undefined;
  let isStored = false;
  let protectionTimer: number | undefined;

  const isActive = computed(
    () =>
      startedAsNew &&
      !isFinished.value &&
      options.isNew() &&
      (options.isReady?.() ?? true) &&
      Boolean(userStore.name) &&
      options.mayCreate(),
  );

  function showOlderDraft() {
    const draft = readDraft(userStore.name!, options.type);
    if (!draft || draft.orderId !== options.orderId) return;
    availableDraft.value = draft;
    protectionTimer = window.setTimeout(() => {
      protectionTimer = undefined;
      store();
    }, DRAFT_PROTECTION_MS);
  }

  function removeOwnDraft() {
    // another tab may have replaced it in the meantime
    if (
      ownSavedAt !== undefined &&
      readDraft(userStore.name!, options.type)?.savedAt === ownSavedAt
    ) {
      removeDraft(userStore.name!, options.type);
    }
    ownSavedAt = undefined;
  }

  function store() {
    if (!isActive.value || isRestoring.value) return;

    isStored = false;
    const values = options.getValues();
    if (!options.hasContent(values)) {
      removeOwnDraft();
      return;
    }
    if (availableDraft.value && protectionTimer !== undefined) return;

    const draft = {
      savedAt: Date.now(),
      label: options.getLabel(values),
      orderId: options.orderId,
      values: values as Record<string, unknown>,
    };
    isStored = writeDraft(userStore.name!, options.type, draft);
    if (!isStored) return;
    ownSavedAt = draft.savedAt;
    availableDraft.value = undefined;
  }

  watch(
    () => (isActive.value ? serializeFormValues(options.getValues()) : undefined),
    (values, previousValues) => {
      if (values === undefined) return;
      if (previousValues === undefined) showOlderDraft();
      store();
    },
    { immediate: true },
  );

  onUnmounted(() => window.clearTimeout(protectionTimer));

  async function continueDraft() {
    const draft = availableDraft.value;
    if (!draft || isRestoring.value) return;

    const values = parseFormValues(initialValues) as Record<string, unknown>;
    for (const field of fields) {
      if (isCompatible(values[field], draft.values[field])) values[field] = draft.values[field];
    }
    isRestoring.value = true;
    try {
      await options.restore(values as T);
    } finally {
      isRestoring.value = false;
    }
    availableDraft.value = undefined;
    ownSavedAt = draft.savedAt;
    store();
  }

  function discardDraft() {
    removeDraft(userStore.name!, options.type);
    availableDraft.value = undefined;
    // input that waited for the end of the protection
    store();
  }

  /**
   * Ends the draft once the entry was created or the user gave it up.
   * An older draft that this form never replaced stays.
   */
  function finish() {
    removeOwnDraft();
    availableDraft.value = undefined;
    isFinished.value = true;
  }

  /** Whether the form can be left without losing anything worth a draft. */
  function isKept() {
    return isActive.value && (isStored || !options.hasContent(options.getValues()));
  }

  return { availableDraft, isRestoring, continueDraft, discardDraft, finish, isKept };
}
