"use client";

import { CheckCircle2, ChevronRight, LoaderCircle, Clock3, XCircle } from "lucide-react";
import type { MouseEvent } from "react";
import type { BatchStatus, CompanyIntelligence, DomainProcessingStage, DomainStatusItem } from "@/lib/types";

interface ProcessingStatusProps {
  items: DomainStatusItem[];
  companies: CompanyIntelligence[];
  status: BatchStatus;
  selectedDomain?: string;
  onSelect: (domain: string, event: MouseEvent<HTMLButtonElement>) => void;
}

const terminalStages = {
  Completed: { label: "Complete", Icon: CheckCircle2, color: "bg-green-100 text-green-900" },
  Failed: { label: "Failed", Icon: XCircle, color: "bg-rose-100 text-rose-900" },
};

export function isProcessed(stage: DomainProcessingStage): stage is keyof typeof terminalStages {
  return Object.prototype.hasOwnProperty.call(terminalStages, stage);
}

export function DomainStatusBadge({ stage, status }: { stage: DomainProcessingStage; status?: BatchStatus }) {
  const running = status === "running" && stage !== "Queued";
  const { label, Icon, color } = isProcessed(stage) ? terminalStages[stage] : {
    label: status === "cancelled" ? "Cancelled" : status === "error" ? "Interrupted" : running ? "Running" : stage,
    Icon: running ? LoaderCircle : Clock3,
    color: running ? "bg-blue-100 text-blue-900" : "bg-slate-100 text-slate-700",
  };
  return (
    <span className={`inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold leading-none ${color}`}>
      <Icon className={Icon === LoaderCircle ? "h-3.5 w-3.5 motion-safe:animate-spin" : "h-3.5 w-3.5"} aria-hidden />
      {label}
    </span>
  );
}

export function ProcessingStatus({ items, companies, status, selectedDomain, onSelect }: ProcessingStatusProps) {
  const byDomain = new Map(companies.map((company) => [company.domain, company]));

  return (
    <div className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain">
      {items.length ? (
        <ul className="divide-y divide-slate-200 border-b border-slate-200">
          {items.map((item) => {
            const company = byDomain.get(item.domain);
            const reachable = company?.leadership.filter((person) => (person.linkedin_url && (person.linkedin_grounded ?? person.grounded)) || person.contact_points?.length).length ?? 0;
            const content = (
              <>
                <span className="min-w-0 break-all text-sm sm:text-base">
                  {company?.company_name && company.company_name !== item.domain && (
                    <span className="sr-only">{company.company_name}, </span>
                  )}
                  {item.domain}
                  {company && item.stage === "Completed" && (
                    <span className="mt-1 block text-xs font-medium text-slate-700">
                      {company.leadership.length} {company.leadership.length === 1 ? "person" : "people"} · {reachable} with published contacts
                    </span>
                  )}
                </span>
                <DomainStatusBadge stage={item.stage} status={status} />
                <ChevronRight className="company-chevron h-4 w-4 text-slate-500" aria-hidden />
              </>
            );
            return (
              <li key={item.domain} className={isProcessed(item.stage) ? "domain-finished" : undefined}>
                {company ? (
                  <button
                    type="button"
                    aria-current={item.domain === selectedDomain ? "true" : undefined}
                    onClick={(event) => onSelect(item.domain, event)}
                    className="company-row"
                  >
                    {content}
                  </button>
                ) : <div className="company-row">{content}</div>}
              </li>
            );
          })}
        </ul>
      ) : <p className="px-5 py-4 text-sm text-slate-600">Run enrichment to see companies here.</p>}
    </div>
  );
}
