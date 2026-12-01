import type { CompanyIntelligence } from "@/lib/types";
import { ConfidenceIndicator } from "./ConfidenceIndicator";
import { EvidenceBadge, isValidHttpUrl } from "./EvidenceLinks";

type Field = {
  title?: string;
  value?: string;
  source?: string;
  grounded?: boolean;
  profile?: string | null;
};

export function CompanyDetails({ company, showEvidence }: { company: CompanyIntelligence; showEvidence: boolean }) {
  const sections: { label: string; sourceTitle: string; fields: Field[] }[] = [
    {
      label: "Company overview",
      sourceTitle: "Overview source",
      fields: [{ value: company.company_overview, source: company.overview_source_url }],
    },
    {
      label: "Target audience",
      sourceTitle: "Audience source",
      fields: [{ value: company.target_audience, source: company.target_audience_source_url }],
    },
    {
      label: "Products",
      sourceTitle: "Product source",
      fields: company.products_services.map(({ name, description, source_url, grounded }) => ({
        title: name, value: description, source: source_url, grounded,
      })),
    },
    {
      label: "Leadership",
      sourceTitle: "Leadership source",
      fields: company.leadership.map(({ name, role, source_url, grounded, linkedin_url }) => ({
        value: role ? `${name} (${role})` : name, source: source_url, grounded,
        profile: linkedin_url !== source_url ? linkedin_url : undefined,
      })),
    },
    {
      label: "Public contacts",
      sourceTitle: "Contact source",
      fields: company.contact_points.map(({ value, source_url, grounded }) => ({
        value, source: source_url, grounded,
      })),
    },
  ];
  const populated = sections.map((section) => ({
    ...section,
    fields: section.fields.filter((field) => field.title || field.value || (showEvidence && isValidHttpUrl(field.source))),
  })).filter((section) => section.fields.length > 0);
  const crawledPages = Array.from(new Set(company.all_processed_urls.filter(isValidHttpUrl)));

  return (
    <div>
      {company.extraction_status.startsWith("Failed") && (
        <p className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{company.extraction_status}</p>
      )}
      {populated.length > 0 ? (
        <dl className="divide-y divide-slate-200 border-y border-slate-200">
          {populated.map(({ label, sourceTitle, fields }) => (
            <div key={label} className="grid gap-2 py-3.5 sm:grid-cols-[minmax(0,24%)_minmax(0,1fr)] sm:gap-5 lg:py-4">
              <dt className="text-base font-bold lg:text-lg">{label}</dt>
              <dd className="min-w-0 space-y-3 text-sm text-slate-900 lg:text-base">
                {fields.map((field, index) => (
                  <div key={`${field.title ?? field.value ?? field.source}-${index}`} className="min-w-0 space-y-1">
                    {field.title && <div className="break-words font-semibold">{field.title}</div>}
                    {field.value && <div className="break-words">{field.value}</div>}
                    {showEvidence && (
                      <div className="flex flex-col items-start gap-1">
                        <EvidenceBadge sourceUrl={field.source} grounded={field.grounded} title={sourceTitle} prefix />
                        <EvidenceBadge sourceUrl={field.profile} label="LinkedIn profile" title="LinkedIn profile" />
                      </div>
                    )}
                  </div>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-slate-600">No profile fields were returned for this company.</p>
      )}
      {showEvidence && crawledPages.length > 0 && (
        <details className="mt-4 text-sm text-slate-700">
          <summary className="cursor-pointer font-medium">Crawled pages ({crawledPages.length})</summary>
          <ul className="mt-2 space-y-2">
            {crawledPages.map((url) => <li key={url}><EvidenceBadge sourceUrl={url} title="Crawled page" /></li>)}
          </ul>
        </details>
      )}
      {!showEvidence && (
        <details className="mt-4 text-sm text-slate-600">
          <summary className="cursor-pointer font-medium">Extraction details</summary>
          <div className="mt-2 space-y-1">
            <p>{company.extraction_status}</p>
            <p><ConfidenceIndicator score={company.confidence_score} /></p>
            <p>Website coverage {Math.round(company.heuristic_confidence_score * 100)}%</p>
            {company.total_tokens_used > 0 && (
              <>
                <p>Model rating {Math.round(company.llm_confidence_score * 100)}%</p>
                <p>{company.total_tokens_used.toLocaleString()} tokens · ${company.estimated_cost_usd.toFixed(5)} estimated cost</p>
              </>
            )}
            {company.confidence_rationale && <p>{company.confidence_rationale}</p>}
          </div>
        </details>
      )}
    </div>
  );
}
