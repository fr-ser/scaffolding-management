<script setup lang="ts">
import RadioButton from "primevue/radiobutton";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";

import OpenInvoicesReport from "@/components/reports/OpenInvoicesReport.vue";
import OrderReport from "@/components/reports/OrderReport.vue";
import { ReportType } from "@/types";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

// in the URL, so that the report is still shown when the user opens an entry and comes back
const reportType = computed({
  get: () =>
    Object.values(ReportType).find((type) => type === route.query.report) ??
    ReportType.overdueOrders,
  set: (report) => router.replace({ query: { report } }),
});
</script>

<template>
  <div class="mb-6 mt-2 ml-2">
    <div class="flex flex-wrap gap-x-4 gap-y-2">
      <div
        v-for="reportTypeValue in ReportType"
        :key="reportTypeValue"
        class="flex items-center gap-2"
      >
        <RadioButton
          v-model="reportType"
          :inputId="reportTypeValue"
          name="dynamic"
          :value="reportTypeValue"
        />
        <label :for="reportTypeValue">{{ t(`reports.types.${reportTypeValue}`) }}</label>
      </div>
    </div>
  </div>
  <OpenInvoicesReport v-if="reportType === ReportType.openInvoices" />
  <OrderReport v-else :key="reportType" :type="reportType" />
</template>
