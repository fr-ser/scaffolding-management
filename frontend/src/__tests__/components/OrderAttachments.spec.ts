import { createTestingPinia } from "@pinia/testing";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import ConfirmDialog from "primevue/confirmdialog";
import { afterEach, expect, test, vi } from "vitest";

import { deleteOrderAttachment, getOrderAttachments } from "@/backendClient";
import OrderAttachments from "@/components/orders/OrderAttachments.vue";
import useConfirmations from "@/composables/useConfirmations";

vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification: vi.fn() }),
}));

enableAutoUnmount(afterEach);

const global = {
  plugins: [createTestingPinia({ createSpy: vi.fn }), PrimeVue],
  // the dialogs are rendered in the body otherwise, out of reach of the wrapper
  stubs: { teleport: true, transition: true, FileUpload: true },
};

const closeSelector = '[role="alertdialog"] [data-pc-name="pcclosebutton"]';
const rejectSelector = '[role="alertdialog"] [data-pc-name="pcrejectbutton"]';
const acceptSelector = '[role="alertdialog"] [data-pc-name="pcacceptbutton"]';

test.each([
  ["cancelled", rejectSelector, false],
  ["closed", closeSelector, false],
  ["confirmed", acceptSelector, true],
])(
  "deletes an attachment only after the confirmation (%s)",
  async (_name, buttonSelector, isDeleted) => {
    vi.mocked(getOrderAttachments).mockResolvedValue([{ name: "plan.pdf", link: "" }]);
    const wrapper = mount(
      {
        components: { ConfirmDialog, OrderAttachments },
        template: "<div><ConfirmDialog /><OrderAttachments order-id='A1' /></div>",
      },
      { global },
    );
    await wrapper.get("button").trigger("click");
    await flushPromises();

    await wrapper.get('button[aria-label="Löschen"]').trigger("click");
    await flushPromises();
    expect(deleteOrderAttachment).not.toHaveBeenCalled();

    await wrapper.get(buttonSelector).trigger("click");
    await flushPromises();
    if (isDeleted) expect(deleteOrderAttachment).toHaveBeenCalledExactlyOnceWith("A1", "plan.pdf");
    else expect(deleteOrderAttachment).not.toHaveBeenCalled();
    expect(wrapper.text().includes("plan.pdf")).toBe(!isDeleted);
  },
);

test.each([
  ["cancelled", rejectSelector, false],
  ["closed", closeSelector, false],
  ["confirmed", acceptSelector, true],
])("answers a %s confirmation", async (_name, buttonSelector, answer) => {
  let confirmation: ReturnType<typeof useConfirmations> | undefined;
  const wrapper = mount(
    {
      components: { ConfirmDialog },
      setup: () => void (confirmation = useConfirmations()),
      template: "<ConfirmDialog />",
    },
    { global },
  );

  const result = confirmation?.showConfirmation("Sure?");
  await flushPromises();
  await wrapper.get(buttonSelector).trigger("click");

  expect(await result).toBe(answer);
});
