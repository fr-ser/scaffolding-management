import { createRouter, createWebHistory } from "vue-router";

import { confirmLeavingPage } from "@/composables/useUnsavedChanges";
import { DocumentKind } from "@/global/types/appTypes";
import * as routes from "@/helpers/routes";
import ArticleView from "@/views/ArticleView.vue";
import AssistantAccessView from "@/views/AssistantAccessView.vue";
import ClientListView from "@/views/ClientListView.vue";
import ClientView from "@/views/ClientView.vue";
import DebugView from "@/views/DebugView.vue";
import DocumentListView from "@/views/DocumentListView.vue";
import DocumentView from "@/views/DocumentView.vue";
import OrderListView from "@/views/OrderListView.vue";
import OrderView from "@/views/OrderView.vue";
import ReportingView from "@/views/ReportingView.vue";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: "/",
      redirect: routes.getClientListPath(),
    },
    {
      path: routes.getClientListPath(),
      component: ClientListView,
    },
    {
      path: routes.getClientEditPath(":id"),
      component: ClientView,
    },
    {
      path: routes.getClientCreatePath(),
      component: ClientView,
    },
    {
      path: routes.getOrderListPath(),
      component: OrderListView,
    },
    {
      path: routes.getReportingPath(),
      component: ReportingView,
    },
    {
      path: routes.getOrderEditPath(":id"),
      component: OrderView,
    },
    {
      path: routes.getOrderCreatePath(),
      component: OrderView,
    },
    {
      path: routes.getDocumentListPath(),
      component: DocumentListView,
    },
    {
      path: routes.getDocumentViewPath(":kind" as unknown as DocumentKind, ":id"),
      component: DocumentView,
    },
    {
      path: routes.getArticleListPath(),
      component: ArticleView,
    },
    {
      path: routes.getDebugPath(),
      component: DebugView,
    },
    {
      path: routes.getAssistantAccessPath(),
      component: AssistantAccessView,
    },
  ],
});

// Query changes stay on the same page with its forms.
router.beforeEach((to, from) => to.path === from.path || confirmLeavingPage());

export default router;
