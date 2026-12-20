<script setup lang="ts">
import Select from "primevue/select";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { ITEM_UNITS, isItemUnit } from "@/global/units";

const { t } = useI18n();
const unit = defineModel<string | undefined>();

defineProps<{
  inputId: string;
  disabled?: boolean;
}>();

// The units are printed on the documents, so they stay German in every language.
// A unit from before the fixed list stays selectable so editing other fields keeps it,
// but it disappears from the options as soon as a standard unit is chosen.
const options = computed(() => {
  const units: { label: string; value: string }[] = ITEM_UNITS.map((value) => ({
    label: value,
    value,
  }));
  if (unit.value != null && !isItemUnit(unit.value)) {
    units.unshift({ label: t("units.outdated", { unit: unit.value }), value: unit.value });
  }
  return units;
});
</script>

<template>
  <Select
    v-model="unit"
    :options="options"
    optionLabel="label"
    optionValue="value"
    :inputId="inputId"
    :disabled="disabled"
    filter
    autoFilterFocus
    resetFilterOnHide
    :emptyFilterMessage="t('common.noResults')"
    showClear
    class="w-full"
    data-testid="unit-select"
  />
</template>
