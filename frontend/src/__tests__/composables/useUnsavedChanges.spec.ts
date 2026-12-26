import { mount } from "@vue/test-utils";
import { type VueWrapper } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";

import useUnsavedChanges, {
  confirmClosingForms,
  confirmLeavingPage,
  discardOpenForms,
} from "@/composables/useUnsavedChanges";

const showConfirmation = vi.hoisted(() => vi.fn());
vi.mock("@/composables/useConfirmations", () => ({ default: () => ({ showConfirmation }) }));

interface Values {
  title?: string | null;
  date?: Date | null;
  items?: { title?: string | null; price?: number | null }[];
}

let wrappers: VueWrapper[] = [];

function openForm(initialValues: Values = {}) {
  const values = ref<Values>(initialValues);
  const isSaving = ref(false);
  let changes!: ReturnType<typeof useUnsavedChanges>;
  const wrapper = mount(
    defineComponent({
      setup() {
        changes = useUnsavedChanges({ getValues: () => values.value, isSaving });
        return () => null;
      },
    }),
  );
  wrappers.push(wrapper);
  return { values, isSaving, wrapper, ...changes };
}

/** Whether the browser would ask before it leaves the page. */
function isUnloadPrevented() {
  return !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
}

afterEach(() => {
  wrappers.forEach((wrapper) => wrapper.unmount());
  wrappers = [];
});

describe("unsaved changes", () => {
  it("are gone when a change is undone by hand", () => {
    const form = openForm({ title: null, date: new Date(2026, 0, 1, 8), items: [{ title: "a" }] });

    form.values.value.title = "text";
    expect(form.hasUnsavedChanges.value).toBe(true);
    form.values.value.title = "";
    expect(form.hasUnsavedChanges.value).toBe(false);

    form.values.value.date = new Date(2026, 0, 2);
    expect(form.hasUnsavedChanges.value).toBe(true);
    // picked in the calendar, which has another time of day
    form.values.value.date = new Date(2026, 0, 1);
    expect(form.hasUnsavedChanges.value).toBe(false);

    form.values.value.items![0].price = 0;
    expect(form.hasUnsavedChanges.value).toBe(true);
    form.values.value.items![0].price = null;
    expect(form.hasUnsavedChanges.value).toBe(false);
  });

  it("do not count values that were filled in and marked as saved", () => {
    const form = openForm();
    form.values.value = { title: "loaded" };
    form.markSaved();
    expect(form.hasUnsavedChanges.value).toBe(false);
  });

  it("do not count while saving, and only later input counts after it", () => {
    const form = openForm();
    form.values.value.title = "sent";
    form.isSaving.value = true;
    expect(form.hasUnsavedChanges.value).toBe(false);
    form.values.value.title = "typed during the request";
    form.markSaved();
    form.isSaving.value = false;
    expect(form.hasUnsavedChanges.value).toBe(true);
    form.values.value.title = "sent";
    expect(form.hasUnsavedChanges.value).toBe(false);
  });

  it("count again after a failed save", () => {
    const form = openForm();
    form.values.value.title = "sent";
    form.isSaving.value = true;
    form.isSaving.value = false;
    expect(form.hasUnsavedChanges.value).toBe(true);
  });

  it("make the browser warn only as long as there are any", () => {
    const addListener = vi.spyOn(window, "addEventListener");
    const form = openForm({ title: "saved" });
    expect(addListener).not.toHaveBeenCalledWith("beforeunload", expect.anything());
    expect(isUnloadPrevented()).toBe(false);

    form.values.value.title = "changed";
    expect(isUnloadPrevented()).toBe(true);
    form.values.value.title = "saved";
    expect(isUnloadPrevented()).toBe(false);

    form.values.value.title = "changed";
    form.wrapper.unmount();
    expect(isUnloadPrevented()).toBe(false);
    addListener.mockRestore();
  });
});

describe("closing", () => {
  it("does not ask without changes", async () => {
    openForm();
    expect(await confirmClosingForms()).toBe(true);
    expect(await confirmLeavingPage()).toBe(true);
    expect(showConfirmation).not.toHaveBeenCalled();
  });

  it("asks once for all forms of the page, also if it is closed twice", async () => {
    let answer!: (isConfirmed: boolean) => void;
    showConfirmation.mockReturnValue(new Promise<boolean>((resolve) => (answer = resolve)));
    const forms = [openForm(), openForm()];
    forms.forEach((form) => (form.values.value.title = "changed"));

    const results = Promise.all([confirmClosingForms(), confirmLeavingPage()]);
    answer(true);
    expect(await results).toEqual([true, true]);
    expect(showConfirmation).toHaveBeenCalledTimes(1);
    expect(forms.some((form) => form.hasUnsavedChanges.value)).toBe(false);
  });

  it("keeps the changes when the user goes on editing", async () => {
    showConfirmation.mockResolvedValue(false);
    const form = openForm();
    form.values.value.title = "changed";
    expect(await confirmLeavingPage()).toBe(false);
    expect(form.hasUnsavedChanges.value).toBe(true);
  });

  it("does not ask after the entry was deleted", async () => {
    const form = openForm();
    form.values.value.title = "changed";
    discardOpenForms();
    expect(await confirmClosingForms()).toBe(true);
    expect(showConfirmation).not.toHaveBeenCalled();
  });
});
