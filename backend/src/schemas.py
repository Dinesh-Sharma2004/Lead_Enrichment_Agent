from typing import List, Optional
from pydantic import BaseModel, Field

class ContactPoint(BaseModel):
    type: str = Field(default="Email", description="Type of contact (e.g., General Email, Sales Email, Support, Phone).")
    value: str = Field(default="", min_length=1, description="The published email address, phone number or professional profile.")
    source_url: str = Field(default="", min_length=1, description="The URL where this contact point was found.")
    grounded: bool = Field(default=True, description="Whether this entry was verified against crawled page URLs.")

class Leader(BaseModel):
    name: str = Field(default="", description="Full name of the leader or key team member.")
    role: str = Field(default="", description="Job title or role of the person.")
    linkedin_url: Optional[str] = Field(default=None, description="LinkedIn profile URL if available.")
    linkedin_source_url: Optional[str] = None
    linkedin_grounded: bool = True
    contact_points: List[ContactPoint] = Field(default_factory=list, description="Contacts published for this person.")
    source_url: str = Field(default="", min_length=1, description="The specific URL where this leadership information was found.")
    grounded: bool = Field(default=True, description="Whether this entry was verified against crawled page URLs.")

class ProductOrService(BaseModel):
    product_url: Optional[str] = Field(default=None, description="Direct link on the company website, when published.")
    name: str = Field(default="", description="Name of the product or service.")
    description: str = Field(default="", min_length=1, description="Brief description of the product or service.")
    source_url: str = Field(default="", min_length=1, description="The URL where this product/service was described.")
    grounded: bool = Field(default=True, description="Whether this entry was verified against crawled page URLs.")

class CompanyIntelligence(BaseModel):
    domain: str = Field(default="", description="The company's domain name.")
    company_name: str = Field(default="Unknown", description="The official name of the company.")
    company_overview: str = Field(default="", description="A short passage from the website describing what the company does.")
    overview_source_url: str = Field(default="", description="The primary URL used to determine the company overview.")
    target_audience: str = Field(default="", description="Description of the target audience or ideal customer profile.")
    target_audience_source_url: str = Field(default="", description="The URL used to determine the target audience.")
    products_services: List[ProductOrService] = Field(default_factory=list, description="List of products or services offered.")
    contact_points: List[ContactPoint] = Field(default_factory=list, description="Public contact emails or phone numbers.")
    leadership: List[Leader] = Field(default_factory=list, description="Key leadership or team members.")
    extraction_status: str = Field(default="Complete", description="Processing outcome for this domain.")
    all_processed_urls: List[str] = Field(default_factory=list, description="All URLs successfully processed during this extraction.")
    total_tokens_used: int = Field(default=0, description="Total LLM tokens consumed for this domain extraction.")
    estimated_cost_usd: float = Field(default=0.0, description="Estimated API cost in USD based on Groq token pricing.")


class SerpSearchResult(BaseModel):
    name: str
    role: str
    linkedin_url: Optional[str] = None

