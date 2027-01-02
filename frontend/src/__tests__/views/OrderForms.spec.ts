import { createTestingPinia } from "@pinia/testing";
import { enableAutoUnmount, flushPromises, shallowMount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRoute, useRouter } from "vue-router";

import {
  buttonStub,
  clickButton,
  getClientMock,
  getInvoiceMock,
  getOrderMock,
  getOverdueNoticeMock,
} from "@/__tests__/helpers/mocks";
import {
  createOrder,
  getClient,
  getClients,
  getOrder,
  isAppErrorCode,
  updateOrder,
} from "@/backendClient";
import InvoiceEdit from "@/components/orders/InvoiceEdit.vue";
import OfferEdit from "@/components/orders/OfferEdit.vue";
import OrderAttachments from "@/components/orders/OrderAttachments.vue";
import { OfferStatus } from "@/global/types/appTypes";
import { UserPermissions } from "@/global/types/backendTypes";
import type { Order } from "@/global/types/entities";
import { readDraft, writeDraft } from "@/helpers/draftStorage";
import { useUserStore } from "@/store";
import OrderView from "@/views/OrderView.vue";

vi.mock("vue-router");
vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification: vi.fn() }),
}));

// the unsaved changes of a form that stays mounted affect the page of the next test
enableAutoUnmount(afterEach);

const slotStub = { template: "<div><slot /></div>" };
const replace = vi.fn();
const push = vi.fn();

async function mountView(params: { id?: string }, query: Record<string, string> = {}) {
  vi.mocked(useRoute).mockReturnValue({ params, query } as unknown as ReturnType<typeof useRoute>);
  vi.mocked(useRouter).mockReturnValue({ replace, push } as unknown as ReturnType<
    typeof useRouter
  >);
  const wrapper = shallowMount(OrderView, {
    global: {
      plugins: [
        createTestingPinia({ createSpy: vi.fn, initialState: { user: { name: "admin" } } }),
      ],
      stubs: {
        Button: buttonStub,
        SubOrderEditor: false,
        Card: { template: "<div><slot name='content' /></div>" },
        FloatLabel: slotStub,
        DraftBanner: false,
        InputText: {
          props: ["modelValue"],
          template:
            "<input :value='modelValue' @input=\"$emit('update:modelValue', $event.target.value)\" />",
        },
        Tabs: slotStub,
        TabList: slotStub,
        Tab: { template: "<div data-testid='tab'><slot /></div>" },
        TabPanels: slotStub,
        TabPanel: slotStub,
      },
    },
  });
  await flushPromises();
  return wrapper;
}

function getOffer(order: Order, id: number) {
  return {
    id,
    order_id: order.id,
    order,
    status: OfferStatus.initial,
    description: "",
    offer_date: "2026-01-01",
    offer_valid_until: "2026-01-15",
    items: [],
    documents: [],
    created_at: 0,
    updated_at: 0,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(getClients).mockResolvedValue({ data: [], totalCount: 0 });
  vi.mocked(getClient).mockResolvedValue(getClientMock());
});

describe("attachments of an order", () => {
  it("are hidden from users who may not see them", async () => {
    vi.mocked(getOrder).mockResolvedValue(getOrderMock());
    const wrapper = await mountView({ id: "A1" });
    expect(wrapper.findComponent(OrderAttachments).exists()).toBe(true);

    useUserStore().permissions = [UserPermissions.CLIENTS_VIEW, UserPermissions.ORDERS_VIEW];
    await flushPromises();
    expect(wrapper.findComponent(OrderAttachments).exists()).toBe(false);
  });
});

describe("sub-orders of an order", () => {
  it("keeps the order fields and the other new sub-orders when one is saved", async () => {
    const order = getOrderMock();
    vi.mocked(getOrder).mockImplementation(async () => ({ ...order }));
    const wrapper = await mountView({ id: order.id });
    await clickButton(wrapper, "Angebot erstellen");
    await clickButton(wrapper, "Rechnung erstellen");
    const invoiceForm = wrapper.findComponent(InvoiceEdit).element;
    await wrapper.get("#order-title").setValue("edited title");

    vi.mocked(getOrder).mockImplementation(async () => ({
      ...order,
      offers: [getOffer(order, 7)],
    }));
    wrapper.findComponent(OfferEdit).vm.$emit("saved", 7);
    await flushPromises();

    expect(wrapper.findComponent(OfferEdit).props("existingOffer")?.id).toBe(7);
    expect(wrapper.findComponent(InvoiceEdit).element).toBe(invoiceForm);
    expect((wrapper.get("#order-title").element as HTMLInputElement).value).toBe("edited title");
    expect(replace).toHaveBeenLastCalledWith(`/orders/${order.id}/edit?kind=Angebot&subOrderId=7`);
  });

  it("keeps an open new offer when an existing one is saved", async () => {
    const order = getOrderMock();
    vi.mocked(getOrder).mockImplementation(async () => ({
      ...order,
      offers: [getOffer(order, 7)],
    }));
    const wrapper = await mountView({ id: order.id });
    await clickButton(wrapper, "Angebot erstellen");
    expect(wrapper.findAllComponents(OfferEdit)).toHaveLength(2);

    wrapper.findAllComponents(OfferEdit)[0].vm.$emit("saved", 7);
    await flushPromises();
    expect(wrapper.findAllComponents(OfferEdit)).toHaveLength(2);
  });

  it("opens the form of a new sub-order from the URL, e.g. after signing in again", async () => {
    const order = getOrderMock();
    vi.mocked(getOrder).mockResolvedValue(order);
    const wrapper = await mountView({ id: order.id }, { kind: "Rechnung", subOrderId: "new" });
    expect(wrapper.findComponent(InvoiceEdit).exists()).toBe(true);
    expect(wrapper.findComponent(OfferEdit).exists()).toBe(false);
  });
});

describe("labels of the sub-order tabs", () => {
  const getDocuments = <Document>(...ids: string[]) =>
    ids.map((id, index) => ({ id, created_at: 100 - index }) as Document);

  it("show the number of issued sub-orders and the date of the others", async () => {
    const order = getOrderMock();
    vi.mocked(getOrder).mockResolvedValue({
      ...order,
      // the latest document can have a lower number, as those of deleted documents are used again
      offers: [{ ...getOffer(order, 1), documents: getDocuments("A2026-01-01", "A2026-01-02") }],
      invoices: [
        getInvoiceMock(order, { id: 1, documents: getDocuments("2026-01-03") }),
        getInvoiceMock(order, { id: 2, documents: [] }),
      ],
      overdue_notices: [getOverdueNoticeMock(order, { documents: getDocuments("M2026-01-04") })],
    });
    const wrapper = await mountView({ id: order.id });
    expect(wrapper.findAll('[data-testid="tab"]').map((tab) => tab.text())).toEqual([
      "Angebot Nr. A2026-01-01",
      "Rechnung Nr. 2026-01-03",
      "Rechnung 01.01.2026",
      "Mahnung Nr. M2026-01-04",
    ]);
  });

  it("are the same when the tabs are grouped", async () => {
    const order = getOrderMock();
    const invoices = ["01", "02", "03", "04", "05"].map((number, id) =>
      getInvoiceMock(order, { id, documents: getDocuments(`2026-01-${number}`) }),
    );
    vi.mocked(getOrder).mockResolvedValue({ ...order, invoices });
    const wrapper = await mountView({ id: order.id });
    expect(wrapper.get('[data-testid="tab"]').text()).toBe("Rechnungen (5)");
    const buttons = wrapper.findAll("button").map((button) => button.text());
    expect(buttons).toContain("Rechnung Nr. 2026-01-05");
  });
});

describe("draft of a new order", () => {
  const values = { title: "draft title", client_id: "K1", status: "Fertig" };
  const storeDraft = () =>
    writeDraft("admin", "order", { savedAt: Date.now(), label: "draft title", values });

  it("loads the client again and is kept until the order was created", async () => {
    storeDraft();
    vi.mocked(getClient).mockResolvedValue({ ...getClientMock(), id: "K1" });
    vi.mocked(createOrder).mockRejectedValueOnce(new Error("login expired"));
    const wrapper = await mountView({});
    await clickButton(wrapper, "Fortsetzen");

    const save = () => wrapper.get('[data-testid="order-save-button"]').trigger("click");
    const errorHandler = vi.fn();
    wrapper.vm.$.appContext.config.errorHandler = errorHandler;
    await save();
    await flushPromises();
    expect(errorHandler).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(readDraft("admin", "order")).toBeDefined();

    vi.mocked(createOrder).mockResolvedValueOnce({ ...getOrderMock(), id: "A1" });
    await save();
    await flushPromises();
    expect(createOrder).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "draft title", client_id: "K1", discount_duration: 7 }),
    );
    expect(readDraft("admin", "order")).toBeUndefined();

    // the page is not left, as the router is mocked
    await save();
    await flushPromises();
    expect(createOrder).toHaveBeenCalledTimes(2);
    expect(updateOrder).toHaveBeenCalledWith("A1", expect.anything());
  });

  it("leaves out a client that was deleted in the meantime", async () => {
    storeDraft();
    vi.mocked(getClient).mockRejectedValue(new Error("not found"));
    vi.mocked(isAppErrorCode).mockReturnValueOnce(true);
    const wrapper = await mountView({});
    await clickButton(wrapper, "Fortsetzen");
    expect((wrapper.get("#order-title").element as HTMLInputElement).value).toBe("draft title");
    expect(wrapper.find('[data-testid="draft-banner"]').exists()).toBe(false);
  });
});
