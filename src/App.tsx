import { lazy, Suspense } from "react";
const GuestPage = lazy(() => import("./guest/GuestPage.js"));
const SocialLinksPage = lazy(() => import("./guest/SocialLinksPage.js"));
const OwnerEntry = lazy(() => import("./workspace/OwnerEntry.js"));
const LegalPage = lazy(() => import("./legal/LegalPage.js"));
const VendorAdmin = lazy(() => import("./vendor/VendorAdmin.js"));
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
      ) : path === "/vendor-login" ? (
        <VendorAdmin />
      ) : path.startsWith("/m/") ? (
        <GuestPage />
      ) : path.startsWith("/s/") ? (
        <SocialLinksPage />
      ) : (
        <OwnerEntry />
      )}
    </Suspense>
  );
}
