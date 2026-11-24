import { lazy, Suspense } from "react";
import { OwnerGate, useOwner } from "../auth.js";
const Workspace = lazy(() => import("./Workspace.js"));
function SelectedWorkspace() {
  const { venue } = useOwner();
  return (
    <Suspense
      fallback={
        <div className="loading-page">
          <p>Loading workspace…</p>
        </div>
      }
    >
      <Workspace key={venue.id} />
    </Suspense>
  );
}
export default function OwnerEntry() {
  return (
    <OwnerGate>
      <SelectedWorkspace />
    </OwnerGate>
  );
}
