"use client";

import { CompanyIntelligence } from "@/lib/types";
import { generateCompanyCsv, triggerFileDownload } from "@/lib/csv";
import { Download } from "lucide-react";

interface ExportResultsProps {
  companies: CompanyIntelligence[];
}

export function ExportResults({ companies }: ExportResultsProps) {
  const handleDownloadJson = () => {
    const jsonStr = JSON.stringify(companies, null, 2);
    triggerFileDownload(jsonStr, "lead_enrichment_results.json", "application/json");
  };

  const handleDownloadCsv = () => {
    const csvStr = generateCompanyCsv(companies);
    triggerFileDownload(csvStr, "lead_enrichment_results.csv", "text/csv;charset=utf-8;");
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={companies.length === 0}
        onClick={handleDownloadCsv}
        className="secondary-button h-10 flex-1 whitespace-nowrap text-[var(--accent)]"
      >
        <Download className="h-4 w-4" aria-hidden />
        Export CSV
      </button>
      <button
        type="button"
        disabled={companies.length === 0}
        onClick={handleDownloadJson}
        className="secondary-button h-10 flex-1 whitespace-nowrap text-[var(--accent)]"
      >
        <Download className="h-4 w-4" aria-hidden />
        Export JSON
      </button>
    </div>
  );
}

