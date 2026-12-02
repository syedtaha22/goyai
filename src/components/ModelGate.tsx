"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { acceptDownload, modelState, prepareModel, retryModel, subscribeModel, type ModelState } from "@/local/client";

const CHECKING: ModelState = { status: "checking" };

function megabytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

function Card({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4">
      <section className="w-full max-w-xl rounded-2xl border-2 border-line bg-surface p-8 text-ink">{children}</section>
    </main>
  );
}

const button = "mt-6 h-14 rounded-xl bg-accent px-8 text-xl font-bold text-surface";

/**
 * Shows the site once the suggestion model is ready. Before that it asks the user to agree to the
 * download, shows its size, and then shows the progress of the download.
 */
export default function ModelGate({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(subscribeModel, modelState, () => CHECKING);

  useEffect(() => {
    void prepareModel();
  }, []);

  if (state.status === "ready") return <>{children}</>;

  if (state.status === "consent") {
    return (
      <Card>
        <h1 className="text-3xl font-bold">Download the sentence model</h1>
        <p className="mt-4 text-xl">
          Goyai writes sentences on this device. It needs to download its model once. The download is {megabytes(state.bytes)}.
        </p>
        <p className="mt-3 text-xl text-ink-soft">
          The model is saved on this device. After that, Goyai works without internet, and your pictures and sentences stay on this device.
        </p>
        <button type="button" onClick={acceptDownload} className={button}>
          Download ({megabytes(state.bytes)})
        </button>
      </Card>
    );
  }

  if (state.status === "loading") {
    const percent = Math.min(100, Math.round((100 * state.loaded) / state.total));

    return (
      <Card>
        <h1 className="text-3xl font-bold">Downloading</h1>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Download progress"
          className="mt-6 h-6 w-full overflow-hidden rounded-full border-2 border-line bg-page"
        >
          <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-3 text-xl" role="status">
          {percent}% ({megabytes(state.loaded)} of {megabytes(state.total)})
        </p>
      </Card>
    );
  }

  if (state.status === "failed") {
    return (
      <Card>
        <h1 className="text-3xl font-bold">The download did not finish</h1>
        <p role="alert" className="mt-4 text-xl text-danger">
          {state.message}
        </p>
        <button type="button" onClick={retryModel} className={button}>
          Try again
        </button>
      </Card>
    );
  }

  return (
    <Card>
      <p className="text-xl" role="status">
        Loading
      </p>
    </Card>
  );
}
