"use client";

import { CompanyIntelligence } from "@/lib/types";
import { EvidenceBadge, ProcessedUrlsList, isValidHttpUrl } from "./EvidenceLinks";

const sectionTitle = "text-sm font-semibold text-slate-200";
const itemStyle = "rounded-lg border border-slate-800 p-3 space-y-1 min-w-0";

export function CompanyDetails({ company }: { company: CompanyIntelligence }) {
  return (
    <div className="space-y-4 border-t border-slate-800 pt-4 text-sm text-slate-300">
      {company.extraction_status !== "Complete" && (
        <p className="text-xs text-slate-400">{company.extraction_status}</p>
      )}

      {(company.company_overview || company.target_audience) && (
        <div className="grid gap-4 md:grid-cols-2">
          {company.company_overview && (
            <section className="space-y-1">
              <h3 className={sectionTitle}>Overview</h3>
              <p>{company.company_overview}</p>
              <EvidenceBadge sourceUrl={company.overview_source_url} />
            </section>
          )}
          {company.target_audience && (
            <section className="space-y-1">
              <h3 className={sectionTitle}>Target audience</h3>
              <p>{company.target_audience}</p>
              <EvidenceBadge sourceUrl={company.target_audience_source_url} />
            </section>
          )}
        </div>
      )}

      {company.products_services.length > 0 && (
        <section className="space-y-2">
          <h3 className={sectionTitle}>Products and services</h3>
          <ul className="grid gap-2 md:grid-cols-2">
            {company.products_services.map((item, index) => (
              <li key={index} className={itemStyle}>
                <h4 className={sectionTitle}>{item.name}</h4>
                <p>{item.description}</p>
                <EvidenceBadge sourceUrl={item.source_url} grounded={item.grounded} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {(company.leadership.length > 0 || company.contact_points.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {company.leadership.length > 0 && (
            <section className="space-y-2">
              <h3 className={sectionTitle}>Leadership</h3>
              <ul className="space-y-2">
                {company.leadership.map((leader, index) => (
                  <li key={index} className={itemStyle}>
                    <h4 className={sectionTitle}>{leader.name}</h4>
                    {leader.role && <p>{leader.role}</p>}
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      <EvidenceBadge
                        sourceUrl={leader.source_url}
                        grounded={leader.grounded}
                        label={!leader.grounded && leader.source_url === leader.linkedin_url ? "LinkedIn search result" : undefined}
                      />
                      {leader.linkedin_url && leader.linkedin_url !== leader.source_url && isValidHttpUrl(leader.linkedin_url) && (
                        <a href={leader.linkedin_url} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-400 underline">
                          LinkedIn profile
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {company.contact_points.length > 0 && (
            <section className="space-y-2">
              <h3 className={sectionTitle}>Public contacts</h3>
              <ul className="space-y-2">
                {company.contact_points.map((contact, index) => (
                  <li key={index} className={itemStyle}>
                    <p className="break-words">{contact.value}</p>
                    <EvidenceBadge sourceUrl={contact.source_url} grounded={contact.grounded} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {(company.all_processed_urls.length > 0 || company.total_tokens_used > 0) && (
        <details className="border-t border-slate-800 pt-3">
          <summary className="cursor-pointer text-xs text-slate-400">Pages and extraction details</summary>
          <div className="space-y-2 pt-2 text-xs text-slate-400">
            <p>Website coverage {Math.round(company.heuristic_confidence_score * 100)}%</p>
            {company.total_tokens_used > 0 && (
              <>
                <p>Model rating {Math.round(company.llm_confidence_score * 100)}%</p>
                <p>{company.total_tokens_used.toLocaleString()} tokens · ${company.estimated_cost_usd.toFixed(5)} estimated cost</p>
              </>
            )}
            {company.confidence_rationale && <p>{company.confidence_rationale}</p>}
            <ProcessedUrlsList urls={company.all_processed_urls} />
          </div>
        </details>
      )}
    </div>
  );
}
