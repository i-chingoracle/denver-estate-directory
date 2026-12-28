import { queryClient } from "@/lib/queryClient";
import { Route as rootRoute } from "@/routes/__root";
import { Route as adminRoute } from "@/routes/admin";
import { Route as indexRoute } from "@/routes/index";
import { Route as listingRoute } from "@/routes/listing.$id";
import { RouterProvider, createRouter } from "@tanstack/react-router";

/**
 * The TanStack Router Vite plugin is not installed in this template, so the
 * route tree is assembled by hand from the exported route objects instead of
 * being generated into `routeTree.gen.ts`.
 */
const routeTree = rootRoute.addChildren([indexRoute, listingRoute, adminRoute]);

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  return <RouterProvider router={router} />;
}
