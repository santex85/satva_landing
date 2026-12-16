from datetime import datetime
from uuid import UUID

from pydantic import ConfigDict, BaseModel, computed_field, field_validator

from app.models.lead import LEAD_STATUSES
from app.services.lead_pages import page_full_label, page_short_label, page_url


class ConsentOut(BaseModel):
    id: int
    consent_at: datetime
    policy_version: str
    ip_address: str | None
    geo_country: str | None = None
    geo_country_code: str | None = None
    geo_city: str | None = None

    model_config = ConfigDict(from_attributes=True)


class LeadOut(BaseModel):
    id: UUID
    type: str
    payload: dict
    created_at: datetime
    source: str | None
    status: str
    archived_at: datetime | None
    promo_id: str | None = None
    promo_optin: bool = False
    page: str | None = None

    @computed_field
    @property
    def page_label(self) -> str:
        return page_short_label(self.page)

    @computed_field
    @property
    def page_title(self) -> str:
        return page_full_label(self.page)

    @computed_field
    @property
    def page_url(self) -> str | None:
        return page_url(self.page)

    model_config = ConfigDict(from_attributes=True)


class LeadDetailOut(LeadOut):
    consents: list[ConsentOut] = []

    model_config = ConfigDict(from_attributes=True)


class LeadUpdate(BaseModel):
    status: str | None = None
    archived: bool | None = None

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str | None) -> str | None:
        if value is None:
            return value
        if value not in LEAD_STATUSES:
            allowed = ", ".join(sorted(LEAD_STATUSES))
            raise ValueError(f"Invalid status. Allowed: {allowed}")
        return value
