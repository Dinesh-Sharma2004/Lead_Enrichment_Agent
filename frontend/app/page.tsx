"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  CompanyIntelligence,
  BatchStatus,
  DomainStatusItem,
  BackendHealthResponse,
} from "@/lib/types";
import { checkBackendHealth } from "@/lib/api";
import { streamEnrichment } from "@/lib/sse";
import { DomainInput } from "@/components/DomainInput";
import { ReviewWorkspace } from "@/components/ReviewWorkspace";
import {
  AlertCircle,
  ExternalLink,
  PanelsTopLeft,
} from "lucide-react";

export default function Home() {
  const [health, setHealth] = useState<BackendHealthResponse | null>(null);
  const [healthChecked, setHealthChecked] = useState(false);
  const [batchStatus, setBatchStatus] = useState<BatchStatus>("idle");
  const [statusItems, setStatusItems] = useState<DomainStatusItem[]>([]);
  const [results, setResults] = useState<CompanyIntelligence[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [showDomainInput, setShowDomainInput] = useState(true);
  const [batchId, setBatchId] = useState(0);

  const abortControllerRef = useRef<AbortController | null>(null);
  const entryRef = useRef<HTMLDivElement>(null);
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterChange = useRef(false);
  const isLoading = batchStatus === "running";

  useEffect(() => {
    async function loadHealth() {
      const h = await checkBackendHealth();
      setHealth(h);
      setHealthChecked(true);
    }
    loadHealth();
  }, []);

  useLayoutEffect(() => {
    if (!focusAfterChange.current) return;
    focusAfterChange.current = false;
    if (showDomainInput) entryRef.current?.querySelector("textarea")?.focus();
    else reviewHeadingRef.current?.focus();
  }, [showDomainInput]);

  const saveResult = (company: CompanyIntelligence) => {
    setResults((prev) => prev.some((item) => item.domain === company.domain)
      ? prev.map((item) => item.domain === company.domain ? company : item)
      : [...prev, company]);
  };

  const handleStartEnrichment = async (domains: string[]) => {
    if (abortControllerRef.current) return;
    focusAfterChange.current = true;
    setShowDomainInput(false);
    setBatchId((id) => id + 1);
    setResults([]);
    setBatchStatus("running");
    setStreamError(null);

    // Initialize domain status items
    const batchDomains = Array.from(new Set(domains));
    const initialStatuses: DomainStatusItem[] = batchDomains.map((domain) => ({
      domain,
      stage: "Queued",
    }));
    setStatusItems(initialStatuses);

    // Setup AbortController for cancel capability
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const isCurrentBatch = () => abortControllerRef.current === controller;
    const finishBatch = (status: "completed" | "error", message: string | null = null) => {
      if (!isCurrentBatch()) return;
      abortControllerRef.current = null;
      setStreamError(message);
      setBatchStatus(status);
    };

    await streamEnrichment(
      batchDomains,
      {
        onStarted: (data) => {
          if (!isCurrentBatch()) return;
          setStatusItems(
            data.domains.map((d) => ({
              domain: d,
              stage: "Queued",
            }))
          );
        },
        onDomainStarted: (data) => {
          if (!isCurrentBatch()) return;
          setStatusItems((prev) =>
            prev.map((item) =>
              item.domain === data.domain
                ? { ...item, stage: "Extracting information" }
                : item
            )
          );
        },
        onDomainCompleted: (data) => {
          if (!isCurrentBatch()) return;
          setStatusItems((prev) =>
            prev.map((item) =>
              item.domain === data.domain
                ? {
                    ...item,
                    stage: data.result.extraction_status.startsWith("Partial")
                      ? "Partial extraction"
                      : "Completed",
                    result: data.result,
                  }
                : item
            )
          );

          saveResult(data.result);
        },
        onDomainFailed: (data) => {
          if (!isCurrentBatch()) return;
          setStatusItems((prev) =>
            prev.map((item) =>
              item.domain === data.domain
                ? {
                    ...item,
                    stage: "Failed",
                    error: data.error,
                    result: data.result,
                  }
                : item
            )
          );

          if (data.result) saveResult(data.result);
        },
        onCompleted: () => finishBatch("completed"),
        onError: (message) => finishBatch("error", message),
      },
      controller.signal
    );

    finishBatch("error", "The connection closed before the batch finished.");
  };

  const handleCancel = () => {
    const controller = abortControllerRef.current;
    if (!controller) return;
    abortControllerRef.current = null;
    controller.abort();
    setBatchStatus("cancelled");
  };

  return (
    <main className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="sticky top-0 z-40 shrink-0 border-b border-slate-200 bg-white">
        <div className="flex h-14 items-center gap-3 px-4 sm:gap-6 sm:px-7">
          <h1 className="page-enter flex min-w-0 items-center gap-2 text-sm font-bold tracking-tight sm:gap-3 sm:text-xl">
            <PanelsTopLeft className="h-5 w-5 shrink-0 text-[var(--accent)] sm:h-6 sm:w-6" aria-hidden />
            Lead Enrichment
          </h1>
          <span className="hidden h-6 border-l border-slate-200 sm:block" aria-hidden />
          <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium sm:text-sm">
            <span className={`h-2 w-2 rounded-full ${health ? "bg-green-600" : healthChecked ? "bg-rose-600" : "bg-slate-400"}`} aria-hidden />
            {health ? "API online" : healthChecked ? "API offline" : "Checking API…"}
          </span>
          <a
            href="/api/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline sm:ml-2"
            aria-label="API docs"
          >
            <span className="hidden sm:inline">API docs</span>
            <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        </div>
      </header>

      <div ref={entryRef} hidden={!showDomainInput} className="shrink-0 border-b border-slate-200 bg-slate-50 px-4 py-5 sm:px-7">
        <DomainInput
          onEnrich={handleStartEnrichment}
          isLoading={isLoading}
          maxDomains={health?.environment?.MAX_DOMAINS_PER_REQUEST || 3}
        />
      </div>

      {streamError && (
        <div role="alert" className="flex shrink-0 items-start gap-3 border-b border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 sm:px-7">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="font-semibold">Couldn’t complete enrichment</p>
            <p className="break-words">{streamError}</p>
          </div>
        </div>
      )}

      <ReviewWorkspace
        key={batchId}
        headingRef={reviewHeadingRef}
        items={statusItems}
        onCancel={handleCancel}
        onNewBatch={showDomainInput ? undefined : () => {
          focusAfterChange.current = true;
          setShowDomainInput(true);
        }}
        status={batchStatus}
        companies={results}
      />
    </main>
  );
}

