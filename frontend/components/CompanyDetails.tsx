import { useState } from "react";
import { Check, Copy, Phone, Mail, UserRound } from "lucide-react";
import type { CompanyIntelligence } from "@/lib/types";
import { EvidenceBadge, isValidHttpUrl } from "./EvidenceLinks";

type Field = {
  title?: string;
  value?: string;
  source?: string;
  grounded?: boolean;
  contactType?: string;
  person?: boolean;
  profile?: string | null;
};

function Contact({ value, type }: { value: string; type: string }) {
  const [feedback, setFeedback] = useState("");
  const email = type.toLowerCase().includes("email");
  const Icon = email ? Mail : Phone;
  const href = email && /^[^\s@?&%#]+@[a-z0-9.-]+$/i.test(value) ? "mailto:" + value :
    !email && /^\+?[\d(). -]+$/.test(value) ? "tel:" + value.replace(/[^\d+]/g, "") : undefined;
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <a href={href} className="inline-flex min-w-0 items-center gap-2 font-semibold text-blue-700 hover:underline">
        <Icon size={17} className="shrink-0" aria-hidden /><span className="break-all">{value}</span>
      </a>
      <button type="button" aria-label={"Copy " + value} className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-md px-2 text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setFeedback("Copied");
          } catch {
            setFeedback("Select the text to copy");
          }
        }}>
        {feedback === "Copied" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        <span role="status">{feedback}</span>
      </button>
    </div>
  );
}

export function CompanyDetails({ company, showEvidence }: { company: CompanyIntelligence; showEvidence: boolean }) {
  const sections: { label: string; sourceTitle: string; fields: Field[] }[] = [
    {
      label: "Company overview",
      sourceTitle: "Overview source",
      fields: [{ value: company.company_overview, source: company.overview_source_url }],
    },
    {
      label: "People",
      sourceTitle: "Team source",
      fields: company.leadership.map(({ name, role, source_url, grounded, linkedin_url }) => ({
        title: name, value: role, person: true, source: source_url, grounded,
        profile: linkedin_url,
      })),
    },
    {
      label: "Public contacts",
      sourceTitle: "Contact source",
      fields: company.contact_points.map(({ type, value, source_url, grounded }) => ({
        value, contactType: type, source: source_url, grounded,
      })),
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
                  <div key={`${field.title ?? field.value ?? field.source}-${index}`} className={field.person ? "relative min-w-0 rounded-xl border border-blue-100 bg-blue-50/60 py-3 pl-14 pr-3" : "min-w-0 space-y-1"}>
                    {field.person && <UserRound aria-hidden className="absolute left-3 top-3 h-8 w-8 rounded-full bg-blue-100 p-1.5 text-blue-800" />}
                    {field.title && <div className="break-words font-semibold">{field.title}</div>}
                    {field.value && (field.contactType ? <Contact value={field.value} type={field.contactType} /> :
                      <div className="break-words leading-relaxed text-slate-800">{field.value}</div>)}
                    {(!showEvidence || field.profile !== field.source) && <EvidenceBadge sourceUrl={field.profile} label="LinkedIn profile" title="LinkedIn profile" />}
                    {!showEvidence && field.grounded === false && (
                      <span className="text-sm text-amber-800">Unconfirmed source</span>
                    )}
                    {showEvidence && (
                      <div className="flex flex-col items-start gap-1">
                        <EvidenceBadge sourceUrl={field.source} grounded={field.grounded} title={sourceTitle} prefix />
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
            {company.total_tokens_used > 0 && (
              <>
                <p>{company.total_tokens_used.toLocaleString()} tokens · ${company.estimated_cost_usd.toFixed(5)} estimated cost</p>
              </>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
