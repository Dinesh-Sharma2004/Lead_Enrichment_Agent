import { memo, useState } from "react";
import { Check, ChevronDown, Copy, ExternalLink, Phone, Mail, Search, UserRound } from "lucide-react";
import type { CompanyIntelligence, Leader, ProductOrService } from "@/lib/types";
import { EvidenceBadge, isValidHttpUrl } from "./EvidenceLinks";

type Field = {
  title?: string;
  value?: string;
  source?: string;
  grounded?: boolean;
  contactType?: string;
  person?: Leader;
  products?: ProductOrService[];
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

function Outreach({ person, company, showEvidence }: { person: Leader; company: string; showEvidence: boolean }) {
  const contacts = person.contact_points ?? [];
  const profile = isValidHttpUrl(person.linkedin_url) && /^https:\/\/(?:[\w-]+\.)*linkedin\.com\/in\//i.test(person.linkedin_url!);
  const profileSource = person.linkedin_source_url;
  const published = person.linkedin_grounded ?? person.grounded;
  const search = "https://www.linkedin.com/search/results/people/?keywords=" + encodeURIComponent([person.name, company, person.role].filter(Boolean).join(" "));
  return (
    <div className="mt-1 space-y-1">
      {contacts.map((point) => (
        <div key={point.type + point.value}>
          <Contact value={point.value} type={point.type} />
          {showEvidence && point.source_url !== person.source_url && (
            <EvidenceBadge sourceUrl={point.source_url} grounded={point.grounded} title="Contact source" prefix />
          )}
        </div>
      ))}
      {profile ? (
        <div className="flex flex-col items-start">
          <EvidenceBadge sourceUrl={person.linkedin_url} label={published ? "LinkedIn profile" : "Possible LinkedIn match"}
            title="LinkedIn profile" grounded={published} />
          {showEvidence && profileSource && profileSource !== person.source_url && profileSource !== person.linkedin_url && (
            <EvidenceBadge sourceUrl={profileSource} title="LinkedIn source" prefix />
          )}
        </div>
      ) : !contacts.length && (
        <div className="flex flex-wrap items-center gap-x-3 text-[15px] text-slate-700">
          <span>No published contact</span>
          <a href={search} target="_blank" rel="noopener noreferrer"
            aria-label={`Search LinkedIn for ${person.name} at ${company}`}
            className="inline-flex min-h-9 items-center gap-1 font-semibold text-blue-700 hover:underline">
            <Search size={15} aria-hidden /> Search LinkedIn
          </a>
        </div>
      )}
    </div>
  );
}

function Offerings({ items, showEvidence }: { items: ProductOrService[]; showEvidence: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, 2);
  return (
    <div>
      <ul className="record-grid">
        {visible.map((item) => (
          <li key={item.name} data-anchor className="min-w-0 break-words border-l-[3px] border-teal-500 pl-3">
            {item.product_url && isValidHttpUrl(item.product_url) ? (
              <a href={item.product_url} target="_blank" rel="noopener noreferrer"
                className="font-semibold text-blue-700 hover:underline">
                {item.name} <ExternalLink size={14} className="inline" aria-hidden />
              </a>
            ) : <h5 className="font-semibold">{item.name}</h5>}
            <p className="mt-0.5 leading-normal text-slate-800">{item.description}</p>
            {showEvidence && (
              <EvidenceBadge sourceUrl={item.source_url} grounded={item.grounded} title="Product or project source" prefix />
            )}
          </li>
        ))}
      </ul>
      {items.length > 2 && (
        <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}
          className="mt-2 inline-flex min-h-10 items-center gap-1 rounded-md text-base font-semibold text-blue-700 hover:underline">
          {expanded ? "Show fewer" : `Show ${items.length - 2} more`}
          <ChevronDown size={16} aria-hidden className={expanded ? "rotate-180" : ""} />
        </button>
      )}
    </div>
  );
}

export function recordSections(company: CompanyIntelligence, showEvidence: boolean) {
  const sections: { label: string; sourceTitle: string; fields: Field[] }[] = [
    {
      label: "Company overview",
      sourceTitle: "Overview source",
      fields: [{ value: company.company_overview, source: company.overview_source_url }],
    },
    {
      label: "People",
      sourceTitle: "Team source",
      fields: company.leadership.map((person) => ({
        title: person.name, value: person.role || "Role not listed", person,
        source: person.source_url, grounded: person.grounded,
      })),
    },
    {
      label: "Company contacts",
      sourceTitle: "Contact source",
      fields: company.contact_points.map(({ type, value, source_url, grounded }) => ({
        value, contactType: type, source: source_url, grounded,
      })),
    },
    {
      label: "Products & projects",
      sourceTitle: "Product or project source",
      fields: company.products_services.length ? [{ products: company.products_services }] : [],
    },
    {
      label: "Target audience",
      sourceTitle: "Audience source",
      fields: [{ value: company.target_audience, source: company.target_audience_source_url }],
    },
  ];
  return sections.map((section) => ({
    ...section,
    fields: section.fields.filter((field) => field.products || field.title || field.value || (showEvidence && isValidHttpUrl(field.source))),
  })).filter((section) => section.fields.length > 0);
}

export const CompanyDetails = memo(function CompanyDetails({ company, sections, showEvidence }: {
  company: CompanyIntelligence;
  sections: ReturnType<typeof recordSections>;
  showEvidence: boolean;
}) {
  const crawledPages = Array.from(new Set(company.all_processed_urls.filter(isValidHttpUrl)));

  return (
    <div>
      {company.extraction_status.startsWith("Failed") && (
        <p className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{company.extraction_status}</p>
      )}
      {sections.length > 0 ? (
        <dl className="divide-y divide-slate-200">
          {sections.map(({ label, sourceTitle, fields }) => (
            <div key={label} data-section={label} tabIndex={-1} className="py-3 first:pt-0">
              <dt data-anchor className="mb-1.5 flex items-center gap-2 text-lg font-bold text-slate-950 sm:text-xl">
                {label}
                {(fields[0].person || fields[0].products || fields[0].contactType) && (
                  <span className="rounded-full bg-slate-100 px-2 text-sm font-semibold text-slate-700">
                    {fields[0].products?.length ?? fields.length}
                  </span>
                )}
              </dt>
              <dd className={fields[0].person || fields[0].contactType ? "record-grid" : "min-w-0 text-base text-slate-900"}>
                {fields.map((field, index) => (
                  <div key={`${field.title ?? field.value ?? field.source}-${index}`} data-anchor={field.products ? undefined : true} className={field.person ? "relative min-w-0 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-2.5" : "min-w-0 space-y-1"}>
                    {field.products && <Offerings items={field.products} showEvidence={showEvidence} />}
                    {field.person && <UserRound aria-hidden className="absolute left-3 top-3 h-5 w-5 text-blue-700" />}
                    {field.title && <div className="break-words pl-7 text-lg font-bold leading-snug">{field.title}</div>}
                    {field.value && (field.contactType ? <Contact value={field.value} type={field.contactType} /> :
                      <div className="break-words leading-normal text-slate-800">{field.value}</div>)}
                    {field.person && <Outreach person={field.person} company={company.company_name || company.domain} showEvidence={showEvidence} />}
                    {!field.person && !showEvidence && field.grounded === false && (
                      <span className="text-sm text-amber-800">Unconfirmed source</span>
                    )}
                    {showEvidence && field.source && field.source !== field.person?.linkedin_url && (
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
        <details className="mt-3 text-base text-slate-800">
          <summary className="cursor-pointer font-medium">Crawled pages ({crawledPages.length})</summary>
          <ul className="mt-2 space-y-2">
            {crawledPages.map((url) => <li key={url}><EvidenceBadge sourceUrl={url} title="Crawled page" /></li>)}
          </ul>
        </details>
      )}
    </div>
  );
});
