from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, TypeAdapter, ValidationError, field_validator


email_adapter = TypeAdapter(EmailStr)


def normalize_email(value: str) -> str:
    email = value.strip()
    local_domain = email.lower().endswith(".local")
    candidate = f"{email[:-6]}.com" if local_domain else email
    try:
        normalized = email_adapter.validate_python(candidate).lower()
    except ValidationError as exc:
        raise ValueError("Enter a valid email address") from exc
    return f"{normalized[:-4]}.local" if local_domain else normalized


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Name must contain at least two non-space characters")
        return value

    @field_validator("password")
    @classmethod
    def password_fits_bcrypt(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be no more than 72 UTF-8 bytes")
        return value


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("password")
    @classmethod
    def password_fits_bcrypt(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be no more than 72 UTF-8 bytes")
        return value


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    model_config = ConfigDict(from_attributes=True)


class AuthOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class OrderOut(BaseModel):
    id: int
    order_number: str | None
    status: str
    delivery_date: date | None
    total_amount: float
    item_name: str
    category: str
    model_config = ConfigDict(from_attributes=True)


class TicketCreate(BaseModel):
    subject: str = Field(min_length=4, max_length=180)
    description: str = Field(min_length=8, max_length=5000)
    category: str = Field(min_length=2, max_length=80)
    order_id: int | str | None = None

    @field_validator("subject", "description", "category")
    @classmethod
    def ticket_text_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank")
        return value


class TicketStatusUpdate(BaseModel):
    status: Literal["open", "in_progress", "resolved", "closed", "escalated", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED", "ESCALATED"]


class TicketOut(BaseModel):
    id: int
    customer_id: int
    order_id: int | None
    subject: str
    description: str
    category: str
    status: str
    priority: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=4000)

    @field_validator("content")
    @classmethod
    def content_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message cannot be blank")
        return value.strip()


class MessageOut(BaseModel):
    id: int
    ticket_id: int
    sender_type: str
    content: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class RefundOut(BaseModel):
    id: int
    order_id: int
    ticket_id: int
    amount: float
    reason: str
    status: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class RefundCreate(BaseModel):
    ticket_id: int = Field(gt=0)
    order_id: int | str
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    reason: str = Field(min_length=5, max_length=500)
    tags_confirmed: bool = False

    @field_validator("reason")
    @classmethod
    def reason_not_blank(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 5:
            raise ValueError("Please provide a brief reason")
        return value


class EscalationOut(BaseModel):
    id: int
    ticket_id: int
    refund_id: int | None
    summary: str
    priority: str
    assigned_to: int | None
    decision: str
    internal_note: str | None
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class RefundRequestOut(BaseModel):
    status: str
    message: str
    refund: RefundOut | None
    escalation: EscalationOut | None


class EscalationDecision(BaseModel):
    decision: Literal["approved", "rejected", "more_information"]
    internal_note: str = Field(min_length=2, max_length=2000)

    @field_validator("internal_note")
    @classmethod
    def note_not_blank(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Please provide a brief review note")
        return value
