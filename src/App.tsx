import { lazy, Suspense } from "react";
const GuestPage = lazy(() => import("./guest/GuestPage.js"));
const OwnerEntry = lazy(() => import("./workspace/OwnerEntry.js"));
export default function App() {
  return (
    <Suspense
      fallback={
        <main className="loading-page">
          <p>Loading…</p>
        </main>
      }
    >
      {window.location.pathname.startsWith("/m/") ? (
        <GuestPage />
      ) : (
        <OwnerEntry />
      )}
    </Suspense>
  );
}
