<script setup lang="ts">
import Button from "primevue/button";
import Card from "primevue/card";
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";

import { getOrderReport } from "@/backendClient";
import usePaginatedList from "@/composables/usePaginatedList";
import { formatIsoDateString } from "@/global/helpers";
import { DocumentKind } from "@/global/types/appTypes";
import { getOrderEditPath } from "@/helpers/routes";
import { getEnumLabel } from "@/i18n/enums";
import type { OrderReportType } from "@/types";

const props = defineProps<{ type: OrderReportType }>();

const { t } = useI18n();

const {
  items: ordersList,
  hasMore,
  load,
  loadMore,
} = usePaginatedList(({ take }) => getOrderReport(props.type, { take }), { isKeptInUrl: true });

onMounted(load);
</script>

<template>
  <div v-for="order in ordersList" :key="order.id">
    <Card class="my-2">
      <template #content>
        <div class="flex flex-row justify-between items-center">
          <div>
            <router-link :to="getOrderEditPath(order.id)">
              <span class="font-bold">{{ t("reports.order") }}</span>
              {{ order.title }}
              <span class="font-bold"> - {{ t("reports.client") }}</span
              >{{ ` ${order.client.first_name} ${order.client.last_name}` }}
              <i class="pi pi-external-link ml-1"></i>
            </router-link>
            <ul class="list-disc pl-6 underline mt-3">
              <li
                class="underlined pb-2"
                v-show="order.offers"
                v-for="item in order.offers"
                :key="item.id"
              >
                <router-link :to="getOrderEditPath(order.id, DocumentKind.offer, item.id)">
                  <span>{{ t("reports.offerFrom") }}</span>{{
                    `${formatIsoDateString(item.offer_date)}`
                  }}
                  <span> - {{ t("reports.offerStatus") }}</span>
                  {{ getEnumLabel("offerStatus", item.status) }}
                  <i class="pi pi-external-link ml-1"></i>
                </router-link>
              </li>
              <li
                class="pb-2"
                v-show="order.invoices"
                v-for="item in order.invoices"
                :key="item.id"
              >
                <router-link :to="getOrderEditPath(order.id, DocumentKind.invoice, item.id)">
                  <span>{{
                    t("reports.invoiceFrom", { date: formatIsoDateString(item.invoice_date) })
                  }}</span>
                  <span>
                    -
                    {{
                      t("reports.paymentStatus", {
                        status: getEnumLabel("paymentStatus", item.status),
                      })
                    }}</span
                  >

                  <i class="pi pi-external-link ml-1"></i>
                </router-link>
              </li>
              <li
                class="pb-2"
                v-show="order.overdue_notices"
                v-for="item in order.overdue_notices"
                :key="item.id"
              >
                <router-link :to="getOrderEditPath(order.id, DocumentKind.overdueNotice, item.id)">
                  <span>{{
                    t("reports.overdueNoticeFrom", {
                      date: formatIsoDateString(item.notice_date),
                    })
                  }}</span>
                  <span>
                    -
                    {{
                      t("reports.paymentStatus", {
                        status: getEnumLabel("overdueNoticePaymentStatus", item.payment_status),
                      })
                    }}
                  </span>
                  <i class="pi pi-external-link ml-1"></i>
                </router-link>
              </li>
            </ul>
          </div>
        </div>
      </template>
    </Card>
  </div>
  <div class="flex justify-center">
    <Button v-if="hasMore" @click="loadMore">{{ t("reports.loadMore") }}</Button>
  </div>
</template>
