import json
import logging
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .agent import handle_message, initial_ticket_reply
from .auth import create_access_token, get_current_user, hash_password, require_admin, verify_password
from .config import settings
from .database import SessionLocal, get_db, initialize_schema
from .models import AuditEvent, Escalation, Message, Order, Refund, Ticket, User
from .schemas import AuthOut, EscalationDecision, EscalationOut, LoginRequest, MessageCreate, MessageOut, OrderOut, RefundCreate, RefundOut, RefundRequestOut, RegisterRequest, TicketCreate, TicketOut, TicketStatusUpdate, UserOut
from .seed import reset_demo_data, seed_data
from .services import audit, owned_order, process_refund, review_escalation

logger = logging.getLogger("shopcare")
logger.setLevel(logging.INFO)


class JsonLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "timestamp": self.formatTime(record, "%Y-%m-%dT%H:%M:%S%z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            entry["exception"] = self.formatException(record.exc_info)
        return json.dumps(entry, ensure_ascii=False)


if not logger.handlers:
    log_handler = logging.StreamHandler()
    log_handler.setFormatter(JsonLogFormatter())
    logger.addHandler(log_handler)
    logger.propagate = False


@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_schema()
    with SessionLocal() as db:
        seed_data(db)
    yield


app = FastAPI(title="ShopCare AI Support Platform", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[item.strip() for item in settings.cors_origins.split(",") if item.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"error": {"code": "validation_error", "message": "Request validation failed", "details": jsonable_encoder(exc.errors())}})


@app.exception_handler(HTTPException)
async def http_error_handler(_: Request, exc: HTTPException):
    return JSONResponse(status_code=exc.status_code, headers=exc.headers, content={"error": {"code": "http_error", "message": str(exc.detail)}})


@app.exception_handler(SQLAlchemyError)
async def database_error_handler(_: Request, exc: SQLAlchemyError):
    logger.error("Database operation failed: %s", type(exc).__name__)
    return JSONResponse(status_code=503, content={"error": {"code": "database_unavailable", "message": "The request could not be completed. Please retry."}})


@app.exception_handler(Exception)
async def unexpected_error_handler(_: Request, exc: Exception):
    logger.exception("Unexpected application error: %s", type(exc).__name__)
    return JSONResponse(status_code=500, content={"error": {"code": "internal_error", "message": "An unexpected error occurred"}})


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/auth/register", response_model=AuthOut, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    user = User(name=payload.name.strip(), email=email, password_hash=hash_password(payload.password), role="customer")
    db.add(user)
    db.commit()
    db.refresh(user)
    return AuthOut(access_token=create_access_token(user), user=user)


@app.post("/api/auth/login", response_model=AuthOut)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    return AuthOut(access_token=create_access_token(user), user=user)


@app.get("/api/auth/me", response_model=UserOut)
def current_user(user: User = Depends(get_current_user)):
    return user


@app.post("/api/auth/logout")
def logout(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    reset_demo_data(db, user)
    return {"status": "ok"}


@app.get("/api/orders", response_model=list[OrderOut])
def list_orders(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return list(db.scalars(select(Order).where(Order.customer_id == user.id).order_by(Order.delivery_date.desc())))


@app.get("/api/orders/{order_id}", response_model=OrderOut)
def order_details(order_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return owned_order(db, user, order_id)


@app.get("/api/admin/orders/{order_id}", response_model=OrderOut)
def admin_order_details(order_id: str, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    order = db.scalar(select(Order).where(Order.order_number == order_id.upper())) if not order_id.isdigit() else db.get(Order, int(order_id))
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


@app.post("/api/tickets", response_model=TicketOut, status_code=status.HTTP_201_CREATED)
def create_ticket(payload: TicketCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    order = None
    if payload.order_id is not None:
        order = owned_order(db, user, payload.order_id)
    ticket = Ticket(customer_id=user.id, order_id=order.id if order else None, subject=payload.subject.strip(), description=payload.description.strip(), category=payload.category.strip())
    db.add(ticket)
    db.flush()
    db.add(Message(ticket_id=ticket.id, sender_type="customer", content=payload.description.strip()))
    db.add(Message(ticket_id=ticket.id, sender_type="agent", content=initial_ticket_reply(db, user, ticket)))
    audit(db, user.id, "ticket_created", "ticket", ticket.id)
    db.commit()
    db.refresh(ticket)
    return ticket


@app.get("/api/tickets", response_model=list[TicketOut])
def list_tickets(status_filter: str | None = Query(default=None, alias="status"), search: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(Ticket).order_by(Ticket.created_at.desc())
    if user.role != "admin":
        query = query.where(Ticket.customer_id == user.id)
    if status_filter:
        query = query.where(Ticket.status == status_filter.upper())
    if search:
        term = f"%{search.strip()}%"
        query = query.where(or_(Ticket.subject.ilike(term), Ticket.description.ilike(term), Ticket.category.ilike(term)))
    return list(db.scalars(query))


def accessible_ticket(db: Session, ticket_id: int, user: User) -> Ticket:
    ticket = db.get(Ticket, ticket_id)
    if ticket is None or (user.role != "admin" and ticket.customer_id != user.id):
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


@app.get("/api/tickets/{ticket_id}", response_model=TicketOut)
def ticket_detail(ticket_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return accessible_ticket(db, ticket_id, user)


@app.get("/api/tickets/{ticket_id}/messages", response_model=list[MessageOut])
def list_messages(ticket_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    accessible_ticket(db, ticket_id, user)
    query = select(Message).where(Message.ticket_id == ticket_id)
    if user.role != "admin":
        query = query.where(Message.sender_type != "internal")
    return list(db.scalars(query.order_by(Message.created_at)))


@app.post("/api/tickets/{ticket_id}/messages", response_model=list[MessageOut], status_code=status.HTTP_201_CREATED)
def create_message(ticket_id: int, payload: MessageCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ticket = accessible_ticket(db, ticket_id, user)
    if user.role == "admin":
        sender_type = "agent"
    else:
        sender_type = "customer"
    customer_message = Message(ticket_id=ticket.id, sender_type=sender_type, content=payload.content)
    db.add(customer_message)
    db.flush()
    if user.role == "admin":
        ticket.status = "IN_PROGRESS"
    else:
        try:
            answer = handle_message(db, user, ticket, payload.content)
        except HTTPException:
            db.rollback()
            raise
        except Exception:
            db.rollback()
            logger.exception("Support agent could not process a message")
            raise HTTPException(status_code=503, detail="Support is temporarily unavailable; your message was not saved. Please retry.")
        db.add(Message(ticket_id=ticket.id, sender_type="agent", content=answer))
    db.commit()
    query = select(Message).where(Message.ticket_id == ticket.id)
    if user.role != "admin":
        query = query.where(Message.sender_type != "internal")
    return list(db.scalars(query.order_by(Message.created_at)))


@app.patch("/api/tickets/{ticket_id}/status", response_model=TicketOut)
def update_ticket_status(ticket_id: int, payload: TicketStatusUpdate, db: Session = Depends(get_db), staff: User = Depends(require_admin)):
    ticket = accessible_ticket(db, ticket_id, staff)
    ticket.status = payload.status.upper()
    audit(db, staff.id, "ticket_status_updated", "ticket", ticket.id, payload.status)
    db.commit()
    db.refresh(ticket)
    return ticket


@app.get("/api/refunds", response_model=list[RefundOut])
def list_refunds(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = select(Refund).order_by(Refund.created_at.desc())
    if user.role != "admin":
        query = query.where(Refund.requested_by == user.id)
    return list(db.scalars(query))


@app.post("/api/refunds", response_model=RefundRequestOut, status_code=status.HTTP_201_CREATED)
def request_refund(
    payload: RefundCreate,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", max_length=160),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    ticket = accessible_ticket(db, payload.ticket_id, user)
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can request refunds")
    refund, escalation, message = process_refund(
        db,
        user,
        ticket,
        payload.order_id,
        payload.amount,
        payload.reason,
        idempotency_key or f"api-refund:{uuid4().hex}",
        tags_confirmed=payload.tags_confirmed,
    )
    return RefundRequestOut(status=refund.status if refund else "NOT_APPROVED", message=message, refund=refund, escalation=escalation)


@app.get("/api/escalations", response_model=list[EscalationOut])
def list_escalations(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return list(db.scalars(select(Escalation).order_by(Escalation.created_at.desc())))


@app.patch("/api/escalations/{escalation_id}", response_model=EscalationOut)
def decide_escalation(escalation_id: int, payload: EscalationDecision, db: Session = Depends(get_db), staff: User = Depends(require_admin)):
    escalation = db.get(Escalation, escalation_id)
    if escalation is None:
        raise HTTPException(status_code=404, detail="Escalation not found")
    return review_escalation(db, staff, escalation, payload.decision, payload.internal_note.strip())


@app.post("/api/tickets/{ticket_id}/escalations", response_model=EscalationOut, status_code=status.HTTP_201_CREATED)
def customer_escalate(ticket_id: int, payload: MessageCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    ticket = accessible_ticket(db, ticket_id, user)
    escalation = Escalation(ticket_id=ticket.id, summary=payload.content, priority="normal")
    db.add(escalation)
    ticket.status = "IN_PROGRESS"
    audit(db, user.id, "escalation_created", "ticket", ticket.id, "Customer requested human support")
    db.commit()
    db.refresh(escalation)
    return escalation


@app.post("/api/tickets/{ticket_id}/notes", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
def add_internal_note(ticket_id: int, payload: MessageCreate, db: Session = Depends(get_db), staff: User = Depends(require_admin)):
    ticket = accessible_ticket(db, ticket_id, staff)
    note = Message(ticket_id=ticket.id, sender_type="internal", content=payload.content)
    db.add(note)
    audit(db, staff.id, "internal_note_added", "ticket", ticket.id)
    db.commit()
    db.refresh(note)
    return note

