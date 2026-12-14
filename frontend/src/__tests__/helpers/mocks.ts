import type { VueWrapper } from "@vue/test-utils";
import { flushPromises } from "@vue/test-utils";

import {
  ClientSalutation,
  OrderStatus,
  OverdueNoticeLevel,
  OverdueNoticePaymentStatus,
  PaymentStatus,
} from "@/global/types/appTypes";
import type { Invoice, Order, OverdueNotice } from "@/global/types/entities";

export function getClientMock() {
  return {
    id: "K" + String(Math.random() * 1_000_000),
    created_at: 1743838005.988,
    updated_at: 1743838005.189,
    salutation: ClientSalutation.mister,
    email: "email9@local.com",
    landline_phone: "+49 1111 9",
    company_name: "Company 9",
    birthday: "2021-01-09",
    comment: "Comment 9",
    mobile_phone: "+49 222 9",
    first_name: "First Name 9",
    last_name: "Last Name 9",
    postal_code: "postal code 9",
    city: "city 9",
    street_and_number: "street and number 9",
    country: "DE",
    reverse_vat: false,
    vat_id: undefined,
  };
}

export function getOrderMock() {
  return {
    id: "A" + String(Math.random() * 1_000_000),
    created_at: 1743840260.87,
    updated_at: 1743840260.87,
    client_id: "K9",
    status: OrderStatus.offer,
    title: "the-title",
    description: "the-description",
    can_have_cash_discount: false,
    discount_duration: 7,
    discount_percentage: 0,
  };
}

export function getInvoiceMock(order: Order, override: Partial<Invoice> = {}): Invoice {
  return {
    id: 1,
    order_id: order.id,
    order,
    status: PaymentStatus.initial,
    service_dates: ["2026-01-01"],
    invoice_date: "2026-01-01",
    payment_target: "2026-01-15",
    description: "",
    items: [],
    created_at: 0,
    updated_at: 0,
    ...override,
  };
}

export function getOverdueNoticeMock(
  order: Order,
  override: Partial<OverdueNotice> = {},
): OverdueNotice {
  return {
    id: 1,
    order_id: order.id,
    order,
    invoice_documents: [],
    description: "",
    notice_date: "2026-01-01",
    payments_until: "2026-01-01",
    payment_target: "2026-01-15",
    notice_level: OverdueNoticeLevel.first,
    payment_status: OverdueNoticePaymentStatus.initial,
    notice_costs: 0,
    default_interest: 0,
    created_at: 0,
    updated_at: 0,
    ...override,
  };
}

/** Renders PrimeVue's Button as a plain button, so that a shallow mount can click it. */
export const buttonStub = {
  props: ["label"],
  emits: ["click"],
  template: "<button @click=\"$emit('click')\">{{ label }}</button>",
};

/** Clicks the button with the given text and waits for the resulting promises. */
export async function clickButton(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll("button").find((item) => item.text() === text);
  if (!button) throw new Error(`Button "${text}" not found`);
  await button.trigger("click");
  await flushPromises();
}
