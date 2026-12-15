"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import { ArrowLeft, Building2, ExternalLink, FileSearch } from "lucide-react";
import type { BatchStatus, CompanyIntelligence, DomainStatusItem } from "@/lib/types";
import { CompanyDetails } from "./CompanyDetails";
import { SourcePreviewProvider } from "./EvidenceLinks";
import { ExportResults } from "./ExportResults";
import { DomainStatusBadge, isProcessed, ProcessingStatus } from "./ProcessingStatus";

const tabs = ["Profile", "Evidence"] as const;
type ReviewTab = typeof tabs[number];

interface ReviewWorkspaceProps {
  companies: CompanyIntelligence[];
  items: DomainStatusItem[];
  status: BatchStatus;
  onCancel: () => void;
  onNewBatch?: () => void;
  headingRef: RefObject<HTMLHeadingElement>;
}

const batchLabels: Record<BatchStatus, string> = {
  idle: "Ready to run",
  running: "Run in progress",
  completed: "Run complete",
  cancelled: "Run cancelled",
  error: "Run interrupted",
};

export function ReviewWorkspace({ companies, items, status, onCancel, onNewBatch, headingRef }: ReviewWorkspaceProps) {
  const [selectedDomain, setSelectedDomain] = useState<string>();
  const [tab, setTab] = useState<ReviewTab>("Profile");
  const [mobileRecordOpen, setMobileRecordOpen] = useState(false);
  const selected = companies.find((company) => company.domain === selectedDomain) ?? companies[0];
  const selectedItem = items.find((item) => item.domain === selected?.domain);
  const processed = items.filter(({ stage }) => isProcessed(stage)).length;
  const progress = items.length ? processed / items.length : 0;
  const failedCount = items.filter(({ stage }) => stage === "Failed").length;

  const recordRef = useRef<HTMLDivElement>(null);
  const recordHeadingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const listPosition = useRef<{ y: number; trigger: HTMLButtonElement }>();

  useLayoutEffect(() => {
    const position = listPosition.current;
    if (!position) return;
    if (mobileRecordOpen) {
      recordHeadingRef.current?.focus({ preventScroll: true });
      recordRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    } else {
      listPosition.current = undefined;
      position.trigger.focus({ preventScroll: true });
      window.scrollTo({ top: position.y, behavior: "instant" });
    }
  }, [mobileRecordOpen]);

  const openCompany = (domain: string, event: MouseEvent<HTMLButtonElement>) => {
    setSelectedDomain(domain);
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      listPosition.current = { y: window.scrollY, trigger: event.currentTarget };
      setMobileRecordOpen(true);
    }
  };

  const changeTab = (next: ReviewTab) => {
    setTab(next);
    if (next !== tab && bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  const handleTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    let next: ReviewTab;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        next = tab === "Profile" ? "Evidence" : "Profile";
        break;
      case "Home":
        next = "Profile";
        break;
      case "End":
        next = "Evidence";
        break;
      default:
        return;
    }
    event.preventDefault();
    changeTab(next);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#review-tab-${next.toLowerCase()}`)?.focus();
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-labelledby="review-title">
      <div className="relative flex shrink-0 items-center justify-between gap-3 border-b border-blue-950 bg-[#102965] px-4 py-4 text-white sm:px-7 sm:py-5">
        <div className="min-w-0">
          <h2 id="review-title" ref={headingRef} tabIndex={-1} className="focus-visible:outline-white text-2xl font-bold tracking-tight sm:text-[2rem] sm:leading-tight">Review batch</h2>
          <p role="status" className="mt-1 flex items-center gap-1.5 text-sm text-blue-100 sm:text-base">
            {status === "running" && (
              <span aria-hidden data-running="true" className="batch-radar relative h-5 w-5 shrink-0 overflow-hidden rounded-full border border-blue-200">
                <span className="radar-sweep absolute inset-0" />
              </span>
            )}
            <span>
            {items.length > 0 && <>{items.length} {items.length === 1 ? "domain" : "domains"} · </>}
            {batchLabels[status]}
            {status === "completed" && failedCount > 0 && <> · {failedCount} failed</>}
            {status === "running" && <> · {processed} processed</>}
            </span>
          </p>
        </div>
        {status === "running" ? (
          <button type="button" onClick={onCancel} className="secondary-button h-11 min-w-24 text-rose-800 focus-visible:outline-white">Cancel</button>
        ) : onNewBatch && (
          <button key="new" type="button" onClick={onNewBatch} className="run-button h-11 shrink-0 rounded-lg border border-blue-400 px-5 text-sm font-bold text-white focus-visible:outline-white">
            New batch
          </button>
        )}
        {items.length > 0 && (
          <div
            role="progressbar"
            aria-label="Batch progress"
            aria-valuenow={Math.round(progress * 100)}
            aria-valuetext={`${processed} of ${items.length} domains processed`}
            className={`batch-progress absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-blue-900 ${status === "running" ? "" : "batch-progress-finished"}`}
          >
            <div className="batch-progress-fill h-full bg-emerald-300" style={{ transform: `scaleX(${progress})` }} />
          </div>
        )}
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(320px,28%)_minmax(0,1fr)]">
        <div className={`min-h-0 flex-col bg-slate-50 lg:border-r lg:border-slate-300 ${mobileRecordOpen ? "hidden lg:flex" : "flex"}`}>
          <h3 className="shrink-0 border-b border-slate-200 px-4 py-4 text-xl font-bold tracking-tight sm:px-5 lg:py-5 lg:text-2xl">Companies</h3>
          <ProcessingStatus
            companies={companies}
            items={items}
            status={status}
            selectedDomain={selected?.domain}
            onSelect={openCompany}
          />
          <div className="shrink-0 border-t border-slate-200 px-4 py-4 sm:px-5 lg:py-5">
            <ExportResults companies={companies} />
          </div>
        </div>

        <div
          ref={recordRef}
          className={`min-h-0 min-w-0 scroll-mt-14 lg:flex lg:flex-col ${mobileRecordOpen ? "flex flex-col" : "hidden"}`}
        >
          <div className="sticky top-14 z-10 shrink-0 bg-white px-4 pt-4 sm:px-7 lg:static lg:pt-5">
            <div>
              <button type="button" className="secondary-button mb-3 lg:hidden" onClick={() => setMobileRecordOpen(false)}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
                Company list
              </button>
              <h3 className="text-xl font-bold tracking-tight lg:text-2xl">Company record</h3>
              {selected && (
                <div className="mt-4 flex items-center gap-3 lg:mt-6 lg:gap-5">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-blue-700 text-white shadow-md shadow-blue-100 lg:h-16 lg:w-16">
                    <Building2 className="h-6 w-6 lg:h-8 lg:w-8" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h4 ref={recordHeadingRef} tabIndex={-1} className="break-words text-2xl font-bold leading-tight tracking-tight lg:text-3xl">
                        {selected.company_name || selected.domain}
                      </h4>
                      {selectedItem && <DomainStatusBadge stage={selectedItem.stage} />}
                    </div>
                    <a className="mt-1 inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline sm:text-base" href={`https://${selected.domain}`} target="_blank" rel="noopener noreferrer">
                      <span className="break-all">{selected.domain}</span>
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
                    </a>
                  </div>
                </div>
              )}
            </div>
            {selected && (
              <div className="mt-3 border-b border-slate-200 lg:mt-4">
              <div role="tablist" aria-label="Company record" className="review-tabs relative grid w-56 grid-cols-2" data-tab={tab}>
                {tabs.map((name) => (
                  <button
                    key={name}
                    id={`review-tab-${name.toLowerCase()}`}
                    type="button"
                    role="tab"
                    aria-selected={tab === name}
                    aria-controls="review-record-panel"
                    tabIndex={tab === name ? 0 : -1}
                    onClick={() => changeTab(name)}
                    onKeyDown={handleTabKey}
                    className="min-h-11 rounded-t-md text-base font-semibold text-slate-700 hover:bg-blue-50 aria-selected:text-[var(--accent)]"
                  >
                    {name}
                  </button>
                ))}
              </div>
              </div>
            )}
          </div>

          <div ref={bodyRef} key={selected?.domain} className="record-body min-h-0 flex-1 px-4 py-4 sm:px-7 lg:overflow-y-auto lg:overscroll-contain lg:py-6">
            {selected ? (
              <div role="tabpanel" id="review-record-panel" aria-labelledby={`review-tab-${tab.toLowerCase()}`} tabIndex={0}>
                <SourcePreviewProvider key={`${tab}-${mobileRecordOpen}`}>
                  <CompanyDetails company={selected} showEvidence={tab === "Evidence"} />
                </SourcePreviewProvider>
              </div>
            ) : (
              <div className="flex min-h-40 flex-col items-center justify-center gap-2 text-sm text-slate-600">
                <FileSearch className="h-6 w-6 text-slate-500" aria-hidden />
                <p className="text-base font-semibold text-slate-900">
                  {status === "running" ? "Finding people and company information…" :
                    status === "cancelled" ? "Enrichment cancelled" : "No records available"}
                </p>
                {status === "running" ? "Results appear here as each website finishes." : "Start a new batch to try again."}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
