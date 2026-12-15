import asyncio
import sys
import json
import re
import pandas as pd
from pathlib import Path

# Ensure backend directory is in sys.path for CLI execution
ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from src.browser import BrowserManager
from src.network import domain_name
from src.agent import process_domain
from src.logger import get_logger
from src.config import MAX_CONCURRENT_DOMAINS

logger = get_logger("main")

def safe_csv_cell(value):
    if isinstance(value, str) and re.match(r"^[\s\ufeff]*[=+@-]", value):
        return "'" + value
    return value


async def main():
    if len(sys.argv) < 2:
        print("Usage: python main.py <domains_file.txt>")
        sys.exit(1)

    input_file = Path(sys.argv[1])
    if not input_file.exists():
        logger.error(f"Input file {input_file} not found.")
        sys.exit(1)

    with open(input_file, 'r') as f:
        domains = []
        for line_number, line in enumerate(f, 1):
            if not line.strip():
                continue
            try:
                domains.append(domain_name(line))
            except ValueError:
                logger.warning("Skipping invalid website on line %s", line_number)
        if not domains:
            sys.exit("No valid websites supplied.")

    logger.info(f"Loaded {len(domains)} domains from {input_file}")

    browser_manager = BrowserManager(max_concurrent=MAX_CONCURRENT_DOMAINS)
    await browser_manager.start()

    tasks = [process_domain(domain, browser_manager) for domain in domains]
    
    try:
        raw_results = await asyncio.gather(*tasks, return_exceptions=True)
    finally:
        await browser_manager.stop()

    results = []
    from src.schemas import CompanyIntelligence
    for domain, res in zip(domains, raw_results):
        if isinstance(res, Exception):
            logger.error("Domain processing failed (%s)", type(res).__name__)
            fallback = CompanyIntelligence(
                domain=domain,
                company_name=domain.split('.')[0].capitalize(),
                company_overview="",
                extraction_status="Failed - Unable to process domain",
            )
            results.append(fallback)
        else:
            results.append(res)


    # Save to JSON
    json_data = [res.model_dump() for res in results]
    with open("output.json", "w") as f:
        json.dump(json_data, f, indent=2)
    logger.info("Saved results to output.json")

    # Save to CSV
    csv_rows = []
    for res in results:
        row = res.model_dump()
        row['products_services'] = "; ".join(
            f"{p['name']}: {p['description']} ({p['source_url']})" for p in row['products_services']
        )
        row['contact_points'] = "; ".join([f"{c['type']}: {c['value']}" for c in row['contact_points']])
        leads = []
        for person in row["leadership"]:
            details = [f"{person['name']} ({person['role']})", person["source_url"]]
            for point in person["contact_points"]:
                details.append(f"{point['type']}: {point['value']} ({point['source_url']})")
            if person["linkedin_url"]:
                details.append(person["linkedin_url"])
                if person["linkedin_source_url"] and person["linkedin_source_url"] not in details:
                    details.append(person["linkedin_source_url"])
                if not person["linkedin_grounded"] or not person["grounded"]:
                    details.append("[Unconfirmed]")
            leads.append(" ".join(details))
        row["leadership"] = "; ".join(leads)
        row['all_processed_urls'] = ", ".join(row['all_processed_urls'])
        csv_rows.append({key: safe_csv_cell(value) for key, value in row.items()})
        
    df = pd.DataFrame(csv_rows)
    df.to_csv("output.csv", index=False)
    logger.info("Saved results to output.csv")

if __name__ == "__main__":
    asyncio.run(main())
