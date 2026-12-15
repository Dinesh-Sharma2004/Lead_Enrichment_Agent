import { CompanyIntelligence } from "./types";

/**
 * Escapes a single CSV field value according to RFC 4180:
 * Wraps values with double quotes and doubles any existing double quotes.
 */
function escapeCsvValue(val: unknown): string {
  if (val === null || val === undefined) return '""';
  const raw = String(val);
  const str = /^[\s\uFEFF]*[=+@-]/.test(raw) ? "'" + raw : raw;
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Converts a list of CompanyIntelligence records into a valid CSV string.
 */
export function generateCompanyCsv(companies: CompanyIntelligence[]): string {
  const headers = [
    "Domain",
    "Company Name",
    "Company Overview",
    "Overview Source URL",
    "Target Audience",
    "Target Audience Source URL",
    "Products & Services",
    "Leadership",
    "Contact Points",
    "Extraction Status",
    "Total Tokens Used",
    "Estimated Cost (USD)",
    "Processed URLs",
  ];

  const rows: string[] = [headers.map(escapeCsvValue).join(",")];

  for (const c of companies) {
    const productsStr = (c.products_services || [])
      .map((p) => `${p.name}: ${p.description} (${p.source_url})${p.product_url ? " " + p.product_url : ""}`)
      .join(" | ");

    const leadershipStr = (c.leadership || [])
      .map((l) => {
        const direct = (l.contact_points ?? []).map((point) => `${point.type}: ${point.value} (${point.source_url})`);
        const li = l.linkedin_url ? `LinkedIn: ${l.linkedin_url}${l.linkedin_grounded === false ? " [Unconfirmed]" : ""}` : "";
        return [l.name, l.role && `(${l.role})`, ...direct, li, l.linkedin_source_url !== l.linkedin_url && l.linkedin_source_url !== l.source_url && l.linkedin_source_url, l.grounded === false && "[Unconfirmed]", l.source_url].filter(Boolean).join(" ");
      })
      .join(" | ");

    const contactsStr = (c.contact_points || [])
      .map((cp) => `${cp.type}: ${cp.value} (${cp.source_url})`)
      .join(" | ");

    const processedUrlsStr = (c.all_processed_urls || []).join(", ");

    const row = [
      c.domain,
      c.company_name,
      c.company_overview,
      c.overview_source_url,
      c.target_audience,
      c.target_audience_source_url,
      productsStr,
      leadershipStr,
      contactsStr,
      c.extraction_status,
      c.total_tokens_used,
      c.estimated_cost_usd,
      processedUrlsStr,
    ];

    rows.push(row.map(escapeCsvValue).join(","));
  }

  return rows.join("\r\n");
}

/**
 * Triggers a browser-side file download without requiring server-side storage.
 */
export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

