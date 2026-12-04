"use client";

import { StateView } from "@/components/StateView";

export default function ErrorBoundary({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="page">
      <div className="card">
        <StateView kind="error" action={<button type="button" className="btn btn--primary" onClick={reset}>Tentar novamente</button>} />
      </div>
    </div>
  );
}
