import { createTestingPinia } from "@pinia/testing";
import { type VueWrapper, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";

import DraftBanner from "@/components/common/DraftBanner.vue";
import useDraft, { DRAFT_PROTECTION_MS } from "@/composables/useDraft";
import useUnsavedChanges, {
  confirmClosingForms,
  confirmLeavingPage,
} from "@/composables/useUnsavedChanges";
import { type DraftType, readDraft, writeDraft } from "@/helpers/draftStorage";
import { useUserStore } from "@/store";

const showConfirmation = vi.hoisted(() => vi.fn());
vi.mock("@/backendClient");
vi.mock("@/composables/useConfirmations", () => ({ default: () => ({ showConfirmation }) }));

interface FormOptions {
  type?: DraftType;
  orderId?: string;
  existing?: { title: string };
  mayCreate?: boolean;
  userName?: string | null;
}

let wrappers: VueWrapper[] = [];

/** A form with the drafts and the unsaved changes, like those of the app. */
function openForm(options: FormOptions = {}) {
  const today = new Date(2026, 11, 16);
  const title = ref(options.existing?.title ?? "");
  const date = ref<Date | null>(today);
  const reference = ref<string | null>(null);
  const items = ref<{ title: string }[]>([]);
  const isExisting = ref(Boolean(options.existing));
  const isSaving = ref(false);
  let draft!: ReturnType<typeof useDraft>;
  let changes!: ReturnType<typeof useUnsavedChanges>;

  const pinia = createTestingPinia({
    createSpy: vi.fn,
    initialState: { user: { name: options.userName === undefined ? "admin" : options.userName } },
  });
  const wrapper = mount(
    defineComponent({
      setup() {
        const getValues = () => ({
          title: title.value,
          date: date.value,
          reference: reference.value,
          items: items.value,
        });
        const formDraft = useDraft({
          type: options.type ?? "offer",
          orderId: options.orderId,
          isNew: () => !isExisting.value,
          mayCreate: () => options.mayCreate ?? true,
          getValues,
          hasContent: (values) => values.title !== "" || values.items.length > 0,
          getLabel: (values) => values.title,
          restore(values) {
            title.value = values.title;
            date.value = values.date;
            reference.value = values.reference;
            items.value = values.items;
          },
        });
        draft = formDraft;
        changes = useUnsavedChanges({ getValues, isSaving, draft: formDraft });
        return () => h(DraftBanner, { draft: formDraft });
      },
    }),
    { global: { plugins: [pinia] } },
  );
  wrappers.push(wrapper);
  const banner = () => wrapper.find('[data-testid="draft-banner"]');

  return {
    title,
    date,
    reference,
    items,
    isExisting,
    isSaving,
    wrapper,
    banner,
    draft,
    changes,
    async type(text: string) {
      title.value = text;
      await flushPromises();
    },
    async click(label: string) {
      await wrapper
        .findAll("button")
        .find((button) => button.text() === label)!
        .trigger("click");
      await flushPromises();
    },
  };
}

function storeOlderDraft(override: { orderId?: string; values?: Record<string, unknown> } = {}) {
  const values = { title: "older", date: new Date(2026, 11, 1), reference: "R1", items: [] };
  writeDraft("admin", "offer", { savedAt: Date.now() - 1000, label: "older", values, ...override });
}

const storedTitle = () => readDraft("admin", "offer")?.values.title;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 16, 12, 30));
});

afterEach(() => {
  wrappers.forEach((wrapper) => wrapper.unmount());
  wrappers = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("storing a draft", () => {
  it("stores every change at once, with the time and the label", async () => {
    const form = openForm();
    await form.type("a");
    expect(storedTitle()).toBe("a");
    await form.type("ab");

    expect(readDraft("admin", "offer")).toMatchObject({
      savedAt: Date.now(),
      label: "ab",
      values: { title: "ab", date: new Date(2026, 11, 16), items: [] },
    });
    expect(form.banner().exists()).toBe(false);
  });

  it("stores nothing for prefilled values, a reference or a date", async () => {
    const form = openForm();
    form.reference.value = "R1";
    form.date.value = new Date(2026, 11, 20);
    await flushPromises();
    expect(localStorage).toHaveLength(0);
  });

  it("removes its draft when the input is removed again", async () => {
    const form = openForm();
    await form.type("a");
    await form.type("");
    expect(localStorage).toHaveLength(0);
  });

  it("stores no draft of an existing entry, even if the form becomes that of a new one", async () => {
    const form = openForm({ existing: { title: "saved" } });
    await form.type("changed");
    form.isExisting.value = false;
    await flushPromises();
    await form.type("changed again");
    expect(localStorage).toHaveLength(0);
  });

  it("stores no draft for users who may not create entries", async () => {
    storeOlderDraft();
    const form = openForm({ mayCreate: false });
    vi.advanceTimersByTime(DRAFT_PROTECTION_MS);
    await form.type("new");
    expect(form.banner().exists()).toBe(false);
    expect(storedTitle()).toBe("older");
  });

  it("stores what was typed before the user name was loaded", async () => {
    const form = openForm({ userName: null });
    await form.type("early");
    expect(localStorage).toHaveLength(0);

    useUserStore().name = "admin";
    await flushPromises();
    expect(storedTitle()).toBe("early");
  });

  it("keeps the form working if the storage is full, but asks before leaving it", async () => {
    showConfirmation.mockResolvedValue(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const form = openForm();
    await form.type("new");
    expect(form.title.value).toBe("new");
    expect(await confirmLeavingPage()).toBe(false);
  });
});

describe("the banner", () => {
  it("shows the time and the label, only for the type, user and order of the draft", () => {
    storeOlderDraft({ orderId: "A1" });

    const text = openForm({ orderId: "A1" }).banner().text();
    expect(text).toContain("older");
    expect(text).toContain("16.12.2026");
    expect(text).toContain("Neue Eingaben überschreiben den Entwurf.");
    expect(openForm({ orderId: "A2" }).banner().exists()).toBe(false);
    expect(openForm({ orderId: "A1", type: "invoice" }).banner().exists()).toBe(false);
    expect(openForm({ orderId: "A1", userName: "partner" }).banner().exists()).toBe(false);
    expect(
      openForm({ orderId: "A1", existing: { title: "saved" } })
        .banner()
        .exists(),
    ).toBe(false);
  });

  it("fills the form on continue and goes on with the draft", async () => {
    storeOlderDraft();
    const form = openForm();
    await form.click("Fortsetzen");

    expect(form.title.value).toBe("older");
    expect(form.date.value).toEqual(new Date(2026, 11, 1));
    expect(form.reference.value).toBe("R1");
    expect(form.banner().exists()).toBe(false);
    expect(form.changes.hasUnsavedChanges.value).toBe(true);
    // without the protection, as there is no older draft anymore
    await form.type("continued");
    expect(storedTitle()).toBe("continued");
  });

  it("keeps the empty value of fields that an older draft misses or has in another shape", async () => {
    storeOlderDraft({ values: { title: "older", items: "not a list", unknown: 1 } });
    const form = openForm();
    form.reference.value = "typed before";
    await form.click("Fortsetzen");

    expect(form.title.value).toBe("older");
    expect(form.items.value).toEqual([]);
    expect(form.reference.value).toBeNull();
    expect(form.date.value).toEqual(new Date(2026, 11, 16));
  });

  it("deletes the draft on discard and stores what was typed before", async () => {
    storeOlderDraft();
    const emptyForm = openForm();
    await emptyForm.click("Verwerfen");
    expect(localStorage).toHaveLength(0);
    expect(emptyForm.banner().exists()).toBe(false);

    storeOlderDraft();
    const form = openForm();
    await form.type("new");
    await form.click("Verwerfen");
    expect(storedTitle()).toBe("new");
  });

  it("protects the draft in the first 5 seconds and then stores the input by itself", async () => {
    storeOlderDraft();
    const form = openForm();
    await form.type("new");
    await vi.advanceTimersByTimeAsync(DRAFT_PROTECTION_MS - 1);
    expect(storedTitle()).toBe("older");
    expect(form.banner().exists()).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(storedTitle()).toBe("new");
    expect(form.banner().exists()).toBe(false);
  });

  it("stays without input, and new input after the 5 seconds overwrites the draft at once", async () => {
    storeOlderDraft();
    const form = openForm();
    await vi.advanceTimersByTimeAsync(DRAFT_PROTECTION_MS * 2);
    expect(form.banner().exists()).toBe(true);
    await form.type("n");
    expect(storedTitle()).toBe("n");
    expect(form.banner().exists()).toBe(false);
  });

  it("replaces the draft of another order without a notice", async () => {
    storeOlderDraft({ orderId: "A1" });
    const form = openForm({ orderId: "A2" });
    await form.type("new");
    expect(readDraft("admin", "offer")).toMatchObject({ orderId: "A2", label: "new" });
  });
});

describe("the end of a draft", () => {
  it("deletes it after the entry was created", async () => {
    const form = openForm();
    await form.type("new");
    form.isSaving.value = true;
    form.isExisting.value = true;
    form.changes.markSaved();
    form.isSaving.value = false;
    await form.type("edited after the creation");
    expect(localStorage).toHaveLength(0);
  });

  it("keeps it when the form is left without closing it", async () => {
    const form = openForm();
    await form.type("new");
    expect(await confirmLeavingPage()).toBe(true);
    form.wrapper.unmount();
    expect(showConfirmation).not.toHaveBeenCalled();
    expect(storedTitle()).toBe("new");
  });

  it.each([true, false])("asks when the form is closed (confirmed: %s)", async (isConfirmed) => {
    showConfirmation.mockResolvedValue(isConfirmed);
    const form = openForm();
    await form.type("new");
    expect(await confirmClosingForms()).toBe(isConfirmed);
    expect(showConfirmation).toHaveBeenCalledTimes(1);
    expect(storedTitle()).toBe(isConfirmed ? undefined : "new");
  });

  it("does not delete an older draft that the closed form never replaced", async () => {
    showConfirmation.mockResolvedValue(true);
    storeOlderDraft();
    const emptyForm = openForm();
    expect(await confirmClosingForms()).toBe(true);
    emptyForm.wrapper.unmount();
    expect(storedTitle()).toBe("older");

    const form = openForm();
    await form.type("typed within the 5 seconds");
    expect(await confirmClosingForms()).toBe(true);
    form.wrapper.unmount();
    await vi.advanceTimersByTimeAsync(DRAFT_PROTECTION_MS);
    expect(storedTitle()).toBe("older");
  });

  it("asks before leaving with input that is not stored yet", async () => {
    showConfirmation.mockResolvedValue(false);
    storeOlderDraft();
    const form = openForm();
    await form.type("typed within the 5 seconds");
    expect(await confirmLeavingPage()).toBe(false);
  });

  it("does not delete the draft that another tab stored in the meantime", async () => {
    const form = openForm();
    await form.type("new");
    vi.advanceTimersByTime(1000);
    const values = { title: "other tab" };
    writeDraft("admin", "offer", { savedAt: Date.now(), label: "other tab", values });
    form.changes.markSaved();
    expect(storedTitle()).toBe("other tab");
  });
});
