"use client";

import React, { useId, useState } from "react";
import { CompanyIntelligence } from "@/lib/types";
import { CompanyDetails } from "./CompanyDetails";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import {
  ChevronDown,
  ChevronUp,
  Building2,
  Users,
  Package,
} from "lucide-react";

interface CompanyCardProps {
  company: CompanyIntelligence;
  defaultExpanded?: boolean;
}

export function CompanyCard({ company, defaultExpanded = false }: CompanyCardProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const detailsId = useId();
  const name = company.company_name || company.domain;

  const isFailed = company.extraction_status.toLowerCase().startsWith("failed");
  const isPartial = company.extraction_status.toLowerCase().startsWith("partial");

  return (
    <div
      className={`rounded-xl border transition-all duration-200 overflow-hidden ${
        isFailed
          ? "border-rose-900/40 bg-slate-900/60"
          : isPartial
          ? "border-amber-900/40 bg-slate-900/80"
          : "border-slate-800 bg-slate-900 hover:border-slate-700"
      }`}
    >
      <button
        type="button"
        onClick={() => setIsExpanded((expanded) => !expanded)}
        aria-expanded={isExpanded}
        aria-controls={detailsId}
        className="w-full text-left p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/40 transition-colors"
      >
        <span className="flex items-start sm:items-center gap-3">
          <span className="p-2.5 rounded-lg bg-slate-800 text-sky-400 border border-slate-700/80 flex-shrink-0">
            <Building2 className="w-5 h-5" />
          </span>

          <span>
            <span className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-slate-100 text-base">{name}</span>
              {name !== company.domain && <span className="text-xs text-slate-400 font-mono">{company.domain}</span>}
            </span>
            {(company.company_overview || isFailed || isPartial) && (
              <span className="text-xs text-slate-400 line-clamp-1 mt-0.5 max-w-xl">
                {company.company_overview || company.extraction_status}
              </span>
            )}
          </span>
        </span>

        <span className="flex items-center gap-3 self-end sm:self-center flex-shrink-0">
          <span className="flex items-center gap-2 text-xs">
            {company.products_services.length > 0 && (
              <span className="inline-flex items-center gap-1" title="Products and services">
                <Package className="w-3 h-3 text-indigo-400" />
                {company.products_services.length}
              </span>
            )}
            {company.leadership.length > 0 && (
              <span className="inline-flex items-center gap-1" title="Leadership">
                <Users className="w-3 h-3 text-emerald-400" />
                {company.leadership.length}
              </span>
            )}
          </span>
          {!isFailed && company.confidence_score > 0 && <ConfidenceIndicator score={company.confidence_score} />}
          {isExpanded ? (
            <ChevronUp className="w-5 h-5 text-slate-400" aria-hidden />
          ) : (
            <ChevronDown className="w-5 h-5 text-slate-400" aria-hidden />
          )}
        </span>
      </button>

      <div id={detailsId} hidden={!isExpanded} className="px-5 pb-5 pt-1">
        {isExpanded && <CompanyDetails company={company} />}
      </div>
    </div>
  );
}

