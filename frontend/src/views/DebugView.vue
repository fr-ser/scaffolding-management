<script setup lang="ts">
import Tab from "primevue/tab";
import TabList from "primevue/tablist";
import TabPanel from "primevue/tabpanel";
import TabPanels from "primevue/tabpanels";
import Tabs from "primevue/tabs";
import { computed } from "vue";

import DatabaseOverview from "@/components/debug/DatabaseOverview.vue";
import DebugLogs from "@/components/debug/DebugLogs.vue";
import Fail2banOverview from "@/components/debug/Fail2banOverview.vue";
import SqlQuery from "@/components/debug/SqlQuery.vue";
import { UserPermissions } from "@/global/types/backendTypes";
import { useUserStore } from "@/store";

const userStore = useUserStore();
const canViewPage = computed(() => userStore.permissions.includes(UserPermissions.DEBUG_PAGE_VIEW));
const canViewLogs = computed(() => userStore.permissions.includes(UserPermissions.LOGS_VIEW));
const canQueryDatabase = computed(() =>
  userStore.permissions.includes(UserPermissions.DATABASE_QUERY),
);
</script>

<template>
  <div class="flex flex-col gap-3">
    <h1 class="text-xl font-bold">Debug</h1>
    <p v-if="!canViewPage">Diese Seite ist nur für die Systemadministration.</p>
    <!-- not lazy: the inputs and results of a tab stay when switching -->
    <Tabs v-else value="logs">
      <TabList>
        <Tab value="logs">Logs</Tab>
        <Tab v-if="canViewLogs" value="fail2ban">fail2ban</Tab>
        <Tab v-if="canQueryDatabase" value="database">Datenbank</Tab>
        <Tab v-if="canQueryDatabase" value="sql">SQL</Tab>
      </TabList>
      <TabPanels>
        <TabPanel value="logs">
          <DebugLogs />
        </TabPanel>
        <TabPanel v-if="canViewLogs" value="fail2ban">
          <Fail2banOverview />
        </TabPanel>
        <TabPanel v-if="canQueryDatabase" value="database">
          <DatabaseOverview />
        </TabPanel>
        <TabPanel v-if="canQueryDatabase" value="sql">
          <SqlQuery />
        </TabPanel>
      </TabPanels>
    </Tabs>
  </div>
</template>
