"use client";

import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from "react";
import { ArrowLeft, Building2, ExternalLink, FileSearch, ListTree } from "lucide-react";
import type { BatchStatus, CompanyIntelligence, DomainStatusItem } from "@/lib/types";
import { CompanyDetails, recordSections } from "./CompanyDetails";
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

  const listRef = useRef<HTMLDivElement>(null);
  const recordHeadingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const listPosition = useRef<{ y: number; trigger: HTMLButtonElement }>();

  useLayoutEffect(() => {
    const position = listPosition.current;
    if (!position) return;
    if (mobileRecordOpen) {
      recordHeadingRef.current?.focus({ preventScroll: true });
    } else {
      listPosition.current = undefined;
      position.trigger.focus({ preventScroll: true });
      if (listRef.current) listRef.current.scrollTop = position.y;
    }
  }, [mobileRecordOpen]);

  const openCompany = (domain: string, event: MouseEvent<HTMLButtonElement>) => {
    setSelectedDomain(domain);
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      listPosition.current = { y: listRef.current?.scrollTop ?? 0, trigger: event.currentTarget };
      setMobileRecordOpen(true);
    }
  };

  const sections = useMemo(() => selected ? recordSections(selected, tab === "Evidence") : [], [selected, tab]);
  const readingPosition = useRef<{ node: HTMLElement; offset: number }>();

  const jumpTo = (label: string) => {
    const pane = bodyRef.current;
    if (!pane) return;
    const target = Array.from(pane.querySelectorAll<HTMLElement>("[data-section]"))
      .find(node => node.dataset.section === label);
    if (!target) return;
    target.focus({ preventScroll: true });
    if (label === sections[0]?.label) pane.scrollTop = 0;
    else pane.scrollTop += target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 8;
  };

  const changeTab = (next: ReviewTab) => {
    if (next === tab) return;
    const pane = bodyRef.current;
    if (pane && pane.scrollTop > 0) {
      const top = pane.getBoundingClientRect().top;
      const node = Array.from(pane.querySelectorAll<HTMLElement>("[data-anchor]"))
        .find(item => item.getBoundingClientRect().bottom > top + 8);
      if (node) readingPosition.current = { node, offset: node.getBoundingClientRect().top - top };
    }
    setTab(next);
  };

  useLayoutEffect(() => {
    const anchor = readingPosition.current;
    readingPosition.current = undefined;
    const pane = bodyRef.current;
    if (anchor && pane?.contains(anchor.node)) {
      pane.scrollTop += anchor.node.getBoundingClientRect().top - pane.getBoundingClientRect().top - anchor.offset;
    }
  }, [tab]);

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
      <div className="relative flex shrink-0 items-center justify-between gap-3 border-b border-blue-950 bg-[#102965] px-3 py-2 text-white sm:px-5 sm:py-2.5">
        <div className="min-w-0 sm:flex sm:items-center sm:gap-4">
          <h2 id="review-title" ref={headingRef} tabIndex={-1} className="focus-visible:outline-white text-xl font-bold tracking-tight sm:text-2xl">Review batch</h2>
          <p role="status" className="flex items-center gap-1.5 text-sm text-blue-100 sm:border-l sm:border-blue-400 sm:pl-4 sm:text-base">
            {status === "running" && (
              <span aria-hidden data-running="true" className="batch-radar relative h-5 w-5 shrink-0 overflow-hidden rounded-full border border-blue-200">
                <span className="radar-sweep absolute inset-0" />
              </span>
            )}
            <span className="tabular-nums">
              <span className="sm:hidden">
                {status === "running" ? `Running · ${processed} of ${items.length}` : batchLabels[status]}
                {status === "completed" && failedCount > 0 && <> · {failedCount} failed</>}
              </span>
              <span className="hidden sm:inline">
                {items.length > 0 && <>{items.length} {items.length === 1 ? "domain" : "domains"} · </>}
                {batchLabels[status]}
                {status === "completed" && failedCount > 0 && <> · {failedCount} failed</>}
                {status === "running" && <> · {processed} processed</>}
              </span>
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

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(320px,27%)_minmax(0,1fr)]">
        <div className={`min-h-0 flex-col bg-slate-50 lg:border-r lg:border-slate-300 ${mobileRecordOpen ? "hidden lg:flex" : "flex"}`}>
          <h3 className="shrink-0 border-b border-slate-200 px-4 py-3 text-xl font-bold tracking-tight sm:px-5">Companies</h3>
          <ProcessingStatus
            listRef={listRef}
            companies={companies}
            items={items}
            status={status}
            selectedDomain={selected?.domain}
            onSelect={openCompany}
          />
          <div className="shrink-0 border-t border-slate-200 px-4 py-3">
            <ExportResults companies={companies} />
          </div>
        </div>

        <div
          className={`min-h-0 min-w-0 lg:flex lg:flex-col ${mobileRecordOpen ? "flex flex-col" : "hidden"}`}
        >
          <div className="shrink-0 border-b border-slate-200 bg-white px-3 py-2 sm:px-5 sm:py-3">
            <h3 className="sr-only">Company record</h3>
            {selected && (
              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between xl:gap-4">
                <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                  <button type="button" aria-label="Company list" className="secondary-button h-10 w-10 shrink-0 p-0 lg:hidden" onClick={() => setMobileRecordOpen(false)}>
                    <ArrowLeft size={20} aria-hidden />
                  </button>
                  <span className="hidden h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-700 text-white lg:grid">
                    <Building2 size={24} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <h4 ref={recordHeadingRef} tabIndex={-1} className="line-clamp-2 break-words text-xl font-bold leading-tight tracking-tight sm:text-2xl" title={selected.company_name || selected.domain}>
                      {selected.company_name || selected.domain}
                    </h4>
                    <a className="flex w-fit max-w-full items-center gap-1.5 text-base font-medium text-[var(--accent)] hover:underline" href={`https://${selected.domain}`} target="_blank" rel="noopener noreferrer">
                      <span className="truncate">{selected.domain}</span>
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
                    </a>
                  </div>
                  {selectedItem && <DomainStatusBadge stage={selectedItem.stage} />}
                </div>
                <div className="flex shrink-0 items-center justify-between gap-2 sm:gap-4">
                  <div role="tablist" aria-label="Company record" className="review-tabs relative grid min-w-0 flex-1 grid-cols-2 rounded-lg bg-slate-100 ring-1 ring-slate-300 sm:max-w-80 md:w-64 xl:w-80" data-tab={tab}>
                    {tabs.map((name) => {
                      const Icon = name === "Profile" ? Building2 : FileSearch;
                      return (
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
                          className="flex min-h-12 items-center justify-center gap-2 rounded-md text-lg font-bold text-slate-800 hover:bg-slate-200 aria-selected:bg-blue-100 aria-selected:text-blue-800 sm:text-xl"
                        >
                          <Icon size={20} className="hidden min-[420px]:block" aria-hidden />
                          {name}
                        </button>
                      );
                    })}
                  </div>
                  {sections.length > 1 && (
                    <label className="relative flex h-11 shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-blue-700">
                      <ListTree size={18} aria-hidden />
                      <span className="hidden min-[480px]:inline md:hidden xl:inline">Jump to</span>
                      <select aria-label="Jump to section" className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0"
                        value="" onChange={event => jumpTo(event.target.value)}>
                        <option value="" disabled>Jump to section</option>
                        {sections.map(({ label }) => <option key={label} value={label}>{label}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          <div ref={bodyRef} key={selected?.domain} className="record-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-5 [overflow-anchor:none]">
            {selected ? (
              <div role="tabpanel" id="review-record-panel" aria-labelledby={`review-tab-${tab.toLowerCase()}`} tabIndex={0}>
                <SourcePreviewProvider view={`${tab}-${mobileRecordOpen}`}>
                  <CompanyDetails company={selected} sections={sections} showEvidence={tab === "Evidence"} />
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
