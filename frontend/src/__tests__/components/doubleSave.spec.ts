import { createTestingPinia } from "@pinia/testing";
import { flushPromises, shallowMount } from "@vue/test-utils";
import { beforeEach, expect, test, vi } from "vitest";
import { type Component } from "vue";
import { useRoute, useRouter } from "vue-router";

import { buttonStub, getOrderMock } from "@/__tests__/helpers/mocks";
import {
  createArticle,
  createClient,
  createCreditNote,
  createInvoice,
  createOffer,
  createOrder,
  createOverdueNotice,
  getClients,
  getDocumentsByOrder,
  updateArticle,
} from "@/backendClient";
import ArticleItem from "@/components/articles/ArticleItem.vue";
import CreditNoteEdit from "@/components/orders/CreditNoteEdit.vue";
import InvoiceEdit from "@/components/orders/InvoiceEdit.vue";
import OfferEdit from "@/components/orders/OfferEdit.vue";
import OverdueNoticeEdit from "@/components/orders/OverdueNoticeEdit.vue";
import { ArticleKind } from "@/global/types/appTypes";
import ClientView from "@/views/ClientView.vue";
import OrderView from "@/views/OrderView.vue";

const acceptAll = vi.hoisted(() => () => ({ validateAndCleanPayload: (data: unknown) => data }));
vi.mock("vue-router");
vi.mock("@/backendClient");
vi.mock("@/composables/useNotifications", () => ({
  default: () => ({ showNotification: vi.fn() }),
}));
vi.mock("@/composables/useArticleLogic", () => ({ useArticleValidation: acceptAll }));
vi.mock("@/composables/useClientLogic", () => ({ useClientValidation: acceptAll }));
vi.mock("@/composables/useOrderLogic", () => ({
  default: () => ({ deleteOrderWithConfirmation: vi.fn() }),
  getAutomaticRentalNote: () => ({ kind: "Hinweis" }),
  useCreditNoteValidation: acceptAll,
  useInvoiceValidation: acceptAll,
  useOfferValidation: acceptAll,
  useOrderValidation: acceptAll,
  useOverdueNoticeValidation: acceptAll,
}));

const routerPush = vi.fn();

beforeEach(() => {
  vi.mocked(useRoute).mockReturnValue({ params: {}, query: {} } as ReturnType<typeof useRoute>);
  vi.mocked(useRouter).mockReturnValue({ push: routerPush } as unknown as ReturnType<
    typeof useRouter
  >);
  vi.mocked(getClients).mockResolvedValue({ data: [], totalCount: 0 });
  vi.mocked(getDocumentsByOrder).mockResolvedValue([]);
});

function getNewArticle() {
  return {
    id: "",
    kind: ArticleKind.heading,
    title: "title",
    description: "description",
    created_at: 0,
    updated_at: 0,
  };
}

async function mountForm(component: Component, props: Record<string, unknown> = {}) {
  const wrapper = shallowMount(component, {
    props,
    global: {
      plugins: [createTestingPinia({ createSpy: vi.fn })],
      stubs: {
        Button: buttonStub,
        SubOrderToolbar: false,
        Card: { template: "<div><slot name='content' /></div>" },
        "router-link": true,
      },
    },
  });
  await flushPromises();
  return wrapper;
}

const orderProps = () => ({ order: getOrderMock() });
const articleProps = () => ({ article: getNewArticle(), isNew: true });

const byText = (text: string) => (button: { text: () => string }) => button.text() === text;
const byTestId = (id: string) => (button: { attributes: (name: string) => string | undefined }) =>
  button.attributes("data-testid") === id;

test.each([
  ["order", OrderView, () => ({}), createOrder, byTestId("order-save-button")],
  ["client", ClientView, () => ({}), createClient, byText("Speichern")],
  ["article", ArticleItem, articleProps, createArticle, byTestId("article-save-button")],
  ["offer", OfferEdit, orderProps, createOffer, byText("Angebot speichern")],
  ["invoice", InvoiceEdit, orderProps, createInvoice, byText("Rechnung speichern")],
  ["credit note", CreditNoteEdit, orderProps, createCreditNote, byText("Gutschrift speichern")],
  [
    "overdue notice",
    OverdueNoticeEdit,
    orderProps,
    createOverdueNotice,
    byText("Mahnung speichern"),
  ],
])("creates only one %s on a double click", async (_name, component, getProps, create, isSave) => {
  vi.mocked(create as () => Promise<unknown>).mockReturnValue(new Promise(() => {}));
  const wrapper = await mountForm(component, getProps());
  const saveButton = wrapper.findAll("button").find(isSave);
  if (!saveButton) throw new Error("Save button not found");

  // without waiting in between, so that the button is not disabled yet
  void saveButton.trigger("click");
  void saveButton.trigger("click");
  await flushPromises();

  expect(create).toHaveBeenCalledTimes(1);
  expect(saveButton.attributes("loading")).toBe("true");
});

test.each([
  ["order", OrderView, createOrder, byTestId("order-save-button")],
  ["client", ClientView, createClient, byText("Speichern")],
])("creates no second %s before the page is left", async (_name, component, create, isSave) => {
  vi.mocked(create as () => Promise<unknown>).mockResolvedValue({ id: "1" });
  routerPush.mockReturnValue(new Promise(() => {}));
  const wrapper = await mountForm(component);
  const saveButton = wrapper.findAll("button").find(isSave);

  await saveButton?.trigger("click");
  await flushPromises();
  expect(routerPush).toHaveBeenCalledTimes(1);
  await saveButton?.trigger("click");
  await flushPromises();

  expect(create).toHaveBeenCalledTimes(1);
});

test("updates a just created article when it is saved again before the list is reloaded", async () => {
  vi.mocked(createArticle).mockResolvedValue({ ...getNewArticle(), id: "Art1" });
  const wrapper = await mountForm(ArticleItem, articleProps());
  const saveButton = wrapper.get('[data-testid="article-save-button"]');

  await saveButton.trigger("click");
  await flushPromises();
  expect(wrapper.emitted("reloadArticleView")).toHaveLength(1);
  await saveButton.trigger("click");
  await flushPromises();

  expect(createArticle).toHaveBeenCalledTimes(1);
  expect(updateArticle).toHaveBeenCalledWith("Art1", expect.objectContaining({ title: "title" }));
});
