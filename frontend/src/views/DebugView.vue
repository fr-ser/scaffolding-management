<script setup lang="ts">
import Tab from "primevue/tab";
import TabList from "primevue/tablist";
import TabPanel from "primevue/tabpanel";
import TabPanels from "primevue/tabpanels";
import Tabs from "primevue/tabs";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import ActivityOverview from "@/components/debug/ActivityOverview.vue";
import AssistantConnections from "@/components/debug/AssistantConnections.vue";
import DebugLogs from "@/components/debug/DebugLogs.vue";
import Fail2banOverview from "@/components/debug/Fail2banOverview.vue";
import SqlQuery from "@/components/debug/SqlQuery.vue";
import { UserPermissions } from "@/global/types/backendTypes";
import { useUserStore } from "@/store";

const { t } = useI18n();
const userStore = useUserStore();
const canViewPage = computed(() => userStore.permissions.includes(UserPermissions.DEBUG_PAGE_VIEW));
const canViewLogs = computed(() => userStore.permissions.includes(UserPermissions.LOGS_VIEW));
const canViewActivity = computed(() =>
  userStore.permissions.includes(UserPermissions.DATABASE_OVERVIEW_VIEW),
);
const canQueryDatabase = computed(() =>
  userStore.permissions.includes(UserPermissions.DATABASE_QUERY),
);
const canManageAssistants = computed(() =>
  userStore.permissions.includes(UserPermissions.ASSISTANTS_MANAGE),
);
// the activity is the overview, so the page opens with it
const firstTab = computed(() => (canViewActivity.value ? "activity" : "logs"));
</script>

<template>
  <div class="flex flex-col gap-3">
    <h1 class="text-xl font-bold">{{ t("debug.title") }}</h1>
    <p v-if="!canViewPage">{{ t("debug.adminOnly") }}</p>
    <!-- not lazy: the inputs and results of a tab stay when switching -->
    <Tabs v-else :value="firstTab">
      <TabList>
        <Tab v-if="canViewActivity" value="activity">{{ t("debug.tabs.activity") }}</Tab>
        <Tab value="logs">{{ t("debug.tabs.logs") }}</Tab>
        <Tab v-if="canViewLogs" value="fail2ban">{{ t("debug.tabs.fail2ban") }}</Tab>
        <Tab v-if="canQueryDatabase" value="sql">{{ t("debug.tabs.sql") }}</Tab>
        <Tab v-if="canManageAssistants" value="assistants">{{ t("debug.tabs.assistants") }}</Tab>
      </TabList>
      <TabPanels>
        <TabPanel v-if="canViewActivity" value="activity">
          <ActivityOverview />
        </TabPanel>
        <TabPanel value="logs">
          <DebugLogs />
        </TabPanel>
        <TabPanel v-if="canViewLogs" value="fail2ban">
          <Fail2banOverview />
        </TabPanel>
        <TabPanel v-if="canQueryDatabase" value="sql">
          <SqlQuery />
        </TabPanel>
        <TabPanel v-if="canManageAssistants" value="assistants">
          <AssistantConnections />
        </TabPanel>
      </TabPanels>
    </Tabs>
  </div>
</template>
