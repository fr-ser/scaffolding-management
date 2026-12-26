import { defineStore } from "pinia";

import { getUserData, logout } from "@/backendClient";
import { UserPermissions } from "@/global/types/backendTypes";

export const useUserStore = defineStore("user", {
  // by default we assume the user has all permissions as this is the most common user case
  state: () => ({
    permissions: [...Object.values(UserPermissions)],
    /** The login name, unknown until the permissions are loaded. */
    name: null as string | null,
  }),
  actions: {
    async loadPermissions() {
      const result = await getUserData();
      this.permissions = result.permissions;
      this.name = result.name;
    },
    /** The reloaded page is rejected, so the browser asks for a login again. */
    async logout() {
      await logout();
      window.location.assign("/");
    },
  },
});
