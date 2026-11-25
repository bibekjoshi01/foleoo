import { lazy, Suspense } from "react";
const GuestPage = lazy(() => import("./guest/GuestPage.js"));
const OwnerEntry = lazy(() => import("./workspace/OwnerEntry.js"));
const LegalPage = lazy(() => import("./legal/LegalPage.js"));
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const legalDocument =
    path === "/privacy" ? "privacy" : path === "/terms" ? "terms" : null;
  return (
    <Suspense
      fallback={
        <main className="loading-page">
          <p>Loading…</p>
        </main>
      }
    >
      {legalDocument ? (
        <LegalPage document={legalDocument} />
      ) : path.startsWith("/m/") ? (
        <GuestPage />
      ) : (
        <OwnerEntry />
      )}
    </Suspense>
  );
}
