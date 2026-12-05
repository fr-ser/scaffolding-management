<script setup lang="ts">
import Select from "primevue/select";
import { computed } from "vue";

import { ITEM_UNITS, isItemUnit } from "@/global/units";

const unit = defineModel<string | undefined>();

defineProps<{
  inputId: string;
  disabled?: boolean;
}>();

// A unit from before the fixed list stays selectable so editing other fields keeps it,
// but it disappears from the options as soon as a standard unit is chosen.
const options = computed(() => {
  const units: { label: string; value: string }[] = ITEM_UNITS.map((value) => ({
    label: value,
    value,
  }));
  if (unit.value != null && !isItemUnit(unit.value)) {
    units.unshift({ label: `${unit.value} (veraltet)`, value: unit.value });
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
    emptyFilterMessage="Keine Ergebnisse gefunden"
    showClear
    class="w-full"
    data-testid="unit-select"
  />
</template>
