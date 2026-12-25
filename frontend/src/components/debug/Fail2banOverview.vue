<script setup lang="ts">
import Button from "primevue/button";
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorDetail, getFail2banStatus } from "@/backendClient";
import type { Fail2banJailConfig, Fail2banStatus } from "@/global/types/backendTypes";
import { formatDuration, formatRelativeTime, formatTimestamp } from "@/helpers/timestamps";

const { t, te } = useI18n();

/** The jails of deployment/fail2ban/jail.local have a label; others are named by their jail name. */
function getJailLabel(jail: string): string {
  const key = `debug.fail2ban.jails.${jail}`;
  return te(key) ? t(key) : jail;
}

const status = ref<Fail2banStatus>();
/** When the status was loaded, in milliseconds, so the relative times do not change until it is reloaded. */
const loadedAt = ref(0);
const errorMessage = ref<string>();
const isLoading = ref(false);

async function load() {
  isLoading.value = true;
  errorMessage.value = undefined;
  try {
    status.value = await getFail2banStatus();
    loadedAt.value = Date.now();
  } catch (error) {
    status.value = undefined;
    errorMessage.value =
      getErrorDetail(error) ?? t("debug.fail2ban.loadFailed", { error: String(error) });
  } finally {
    isLoading.value = false;
  }
}

onMounted(load);

function formatBanTime(seconds: number | null): string {
  return seconds === null ? t("debug.fail2ban.permanent") : formatDuration(seconds);
}

function describeRepeatedBans(config: Fail2banJailConfig): string {
  if (!config.ban_time_increment) return t("debug.fail2ban.repeatedBansSame");
  if (config.max_ban_time === null) return t("debug.fail2ban.repeatedBansLonger");
  return t("debug.fail2ban.repeatedBansLongerUpTo", {
    duration: formatDuration(config.max_ban_time),
  });
}

function formatTime(timestamp: number): string {
  return `${formatTimestamp(timestamp)} (${formatRelativeTime(timestamp, loadedAt.value)})`;
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <Button
        :label="t('common.refresh')"
        icon="pi pi-refresh"
        severity="secondary"
        :loading="isLoading"
        @click="load"
      />
    </div>
    <p v-if="errorMessage" class="text-red-600" data-testid="fail2ban-error">
      {{ errorMessage }}
    </p>
    <p v-else-if="status?.state === 'not_installed'" data-testid="fail2ban-message">
      {{ t("debug.fail2ban.notInstalled") }}
    </p>
    <p
      v-else-if="status?.state === 'not_running'"
      class="text-red-600"
      data-testid="fail2ban-message"
    >
      {{ t("debug.fail2ban.notRunning", { detail: status.detail }) }}
    </p>
    <template v-else-if="status?.state === 'running'">
      <p v-if="status.jails.length === 0" data-testid="fail2ban-message">
        {{ t("debug.fail2ban.noJails") }}
      </p>
      <section
        v-for="jail in status.jails"
        :key="jail.name"
        class="jail"
        :data-testid="`fail2ban-jail-${jail.name}`"
      >
        <h2 class="jail-title">
          {{ getJailLabel(jail.name) }}
          <span class="font-mono font-normal text-sm text-gray-500">{{ jail.name }}</span>
        </h2>
        <div class="flex flex-col gap-2 p-3">
          <dl class="counters">
            <dt>{{ t("debug.fail2ban.currentlyFailed") }}</dt>
            <dd>{{ jail.currently_failed }}</dd>
            <dt>{{ t("debug.fail2ban.totalFailed") }}</dt>
            <dd>{{ jail.total_failed }}</dd>
            <dt>{{ t("debug.fail2ban.totalBanned") }}</dt>
            <dd>{{ jail.total_banned }}</dd>
          </dl>
          <h3 class="text-sm font-bold">{{ t("debug.fail2ban.configuration") }}</h3>
          <p v-if="jail.config === null" class="text-gray-500">
            {{ t("debug.fail2ban.noConfiguration") }}
          </p>
          <dl v-else class="configuration">
            <dt>{{ t("debug.fail2ban.maxRetry") }}</dt>
            <dd>{{ jail.config.max_retry }}</dd>
            <dt>{{ t("debug.fail2ban.findTime") }}</dt>
            <dd>{{ formatDuration(jail.config.find_time) }}</dd>
            <dt>{{ t("debug.fail2ban.banTime") }}</dt>
            <dd>{{ formatBanTime(jail.config.ban_time) }}</dd>
            <!-- a permanent ban cannot be followed by another -->
            <template v-if="jail.config.ban_time !== null">
              <dt>{{ t("debug.fail2ban.repeatedBans") }}</dt>
              <dd>{{ describeRepeatedBans(jail.config) }}</dd>
            </template>
            <dt>{{ t("debug.fail2ban.ignoredAddresses") }}</dt>
            <dd>
              {{ jail.config.ignored_ips.join(", ") || t("debug.fail2ban.noIgnoredAddresses") }}
            </dd>
          </dl>
          <template v-if="jail.bans === null">
            <p>{{ t("debug.fail2ban.bannedAddresses", { count: jail.banned_ips.length }) }}</p>
            <ul class="flex flex-wrap gap-x-4 font-mono text-sm">
              <li v-for="ip in jail.banned_ips" :key="ip" class="wrap-anywhere">{{ ip }}</li>
            </ul>
          </template>
          <p v-else-if="jail.bans.length === 0" class="text-gray-500">
            {{ t("debug.fail2ban.noBans") }}
          </p>
          <div v-else class="bans">
            <table>
              <thead>
                <tr>
                  <th>{{ t("debug.fail2ban.ipAddress") }}</th>
                  <th>{{ t("debug.fail2ban.bannedSince") }}</th>
                  <th>{{ t("debug.fail2ban.bannedUntil") }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="ban in jail.bans" :key="ban.ip">
                  <td class="font-mono">{{ ban.ip }}</td>
                  <td>
                    <!-- on small screens the header is hidden and each cell gets its own line -->
                    <span class="sm:hidden text-gray-500">{{
                      t("debug.fail2ban.bannedSinceWithColon")
                    }}</span>
                    {{ formatTime(ban.banned_since) }}
                  </td>
                  <td>
                    <span class="sm:hidden text-gray-500">{{
                      t("debug.fail2ban.bannedUntilWithColon")
                    }}</span>
                    {{
                      ban.banned_until === null
                        ? t("debug.fail2ban.permanent")
                        : formatTime(ban.banned_until)
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/* a box with a title bar, so that it is clear where each jail starts and ends */
.jail {
  border: 1px solid var(--p-surface-300);
  border-radius: 6px;
  overflow: hidden;
}

.jail-title {
  padding: 0.5rem 0.75rem;
  background-color: var(--p-surface-100);
  border-bottom: 1px solid var(--p-surface-300);
  font-weight: bold;
}

.counters,
.configuration {
  display: grid;
  grid-template-columns: auto auto;
  justify-content: start;
  column-gap: 1rem;
  font-size: 0.9rem;
}

.counters dd {
  text-align: right;
}

.bans {
  width: fit-content;
  max-width: 100%;
  overflow: auto;
  border: 1px solid var(--p-surface-300);
  background-color: var(--p-surface-0);
}

.bans table {
  border-collapse: collapse;
  font-size: 0.9rem;
}

.bans th {
  background-color: var(--p-surface-100);
  text-align: left;
}

.bans th,
.bans td {
  padding: 0.25rem 0.75rem;
  border-bottom: 1px solid var(--p-surface-200);
  white-space: nowrap;
}

/* small screens (below the `sm` breakpoint): each ban gets three lines instead of three columns */
@media (width < 40rem) {
  /*
   * The hidden header is positioned relative to the nearest positioned ancestor.
   * Without one, that is the page instead of the scrolling content, so the header of a table further down
   * makes the page taller than the screen and scrolling to its end pushes the navigation bar away.
   */
  .bans table {
    position: relative;
  }

  .bans thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .bans table,
  .bans tbody,
  .bans tr,
  .bans td {
    display: block;
  }

  .bans tbody tr {
    padding: 0.4rem 0.75rem;
    border-bottom: 1px solid var(--p-surface-200);
  }

  .bans td {
    padding: 0;
    border-bottom: none;
    white-space: normal;
  }
}
</style>
