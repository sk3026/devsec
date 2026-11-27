from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import AuditEvent, Escalation, Order, Refund, Ticket, User, utcnow


RETURN_WINDOWS = {"electronics": 7, "apparel": 30, "home": 14}
TAG_CONFIRMATION_PROMPT = (
    "Before I can process a return, refund, or replacement, please confirm that the original "
    "brand/price tags and packaging are intact. Keep all necessary tags attached."
)


def return_window_for(category: str) -> int:
    return RETURN_WINDOWS.get(category.strip().lower(), 30)


def days_since_delivery(order: Order) -> int:
    if order.delivery_date is None:
        raise HTTPException(status_code=409, detail="This order does not have a delivery date yet.")
    return (date.today() - order.delivery_date).days


def owned_order(db: Session, user: User, order_id: int | str) -> Order:
    statement = select(Order).where(Order.customer_id == user.id)
    if isinstance(order_id, int) or (isinstance(order_id, str) and order_id.strip().isdigit()):
        statement = statement.where(Order.id == int(order_id))
    else:
        statement = statement.where(Order.order_number == order_id.strip().upper())
    order = db.scalar(statement)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


def owned_ticket(db: Session, user: User, ticket_id: int) -> Ticket:
    ticket = db.get(Ticket, ticket_id)
    if not ticket or (user.role != "admin" and ticket.customer_id != user.id):
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


def audit(db: Session, actor_id: int | None, action: str, entity_type: str, entity_id: int | None, details: str = "") -> None:
    db.add(AuditEvent(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details,
    ))


def process_refund(
    db: Session,
    user: User,
    ticket: Ticket,
    order_id: int | str,
    amount: Decimal,
    reason: str,
    idempotency_key: str,
    tags_confirmed: bool = False,
) -> tuple[Refund | None, Escalation | None, str]:
    order = owned_order(db, user, order_id)
    if ticket.customer_id != user.id:
        raise HTTPException(status_code=403, detail="Ticket does not belong to this customer")
    if ticket.order_id not in (None, order.id):
        raise HTTPException(status_code=409, detail="Ticket is linked to a different order")
    ticket.order_id = order.id

    existing = db.scalar(select(Refund).where(Refund.idempotency_key == idempotency_key))
    if existing:
        if existing.order_id != order.id or existing.requested_by != user.id:
            raise HTTPException(status_code=409, detail="This idempotency key was already used for a different refund request.")
        return (
            existing,
            db.scalar(select(Escalation).where(Escalation.refund_id == existing.id)),
            "This refund request was already processed. Keep all necessary original tags attached and the packaging intact.",
        )
    existing = db.scalar(select(Refund).where(Refund.order_id == order.id))
    if existing:
        message = {
            "PENDING": "A refund request for this order is already waiting for Support Admin approval. Keep all necessary original tags attached and the packaging intact.",
            "APPROVED": "This order's refund has already been approved. Keep all necessary original tags attached and the packaging intact for pickup.",
            "REJECTED": "This order's refund request was rejected. Please contact Support if you need help, and keep all necessary original tags attached.",
        }.get(existing.status.upper(), "A refund request for this order already exists.")
        return existing, db.scalar(select(Escalation).where(Escalation.refund_id == existing.id)), message

    normalized_status = order.status.upper()
    if normalized_status == "IN_PROCESS":
        if amount != order.total_amount:
            raise HTTPException(status_code=422, detail="An in-process order can only be cancelled for a full refund.")
        refund = Refund(
            order_id=order.id,
            ticket_id=ticket.id,
            amount=order.total_amount,
            reason=reason,
            status="APPROVED",
            tags_confirmed=False,
            requested_by=user.id,
            idempotency_key=idempotency_key,
        )
        order.status = "CANCELLED"
        ticket.status = "RESOLVED"
        db.add(refund)
        db.flush()
        audit(db, user.id, "order_cancelled", "order", order.id, "Pre-delivery cancellation and full refund approved.")
        db.commit()
        db.refresh(refund)
        return refund, None, "Your in-process order has been cancelled and a full refund approved."

    if normalized_status != "DELIVERED":
        raise HTTPException(
            status_code=409,
            detail=f"A refund cannot be requested for an order with status {normalized_status}. Keep all necessary original tags attached.",
        )

    days = days_since_delivery(order)
    window = return_window_for(order.category)
    if days > window:
        message = (
            f"The return date for this item has passed ({days} days since delivery; {order.category} return window is "
            f"{window} days). Under company policy, this item cannot be refunded and can only be replaced/exchanged—"
            "please ensure all necessary original tags remain attached."
        )
        audit(db, user.id, "refund_denied_expired_window", "order", order.id, message)
        db.commit()
        return None, None, message

    if not tags_confirmed:
        return None, None, TAG_CONFIRMATION_PROMPT
    if amount > order.total_amount:
        raise HTTPException(status_code=422, detail="Refund amount cannot exceed the order total.")
    if amount != order.total_amount:
        raise HTTPException(status_code=422, detail="Company policy supports a full refund for eligible returned orders.")

    if amount > Decimal("5000.00"):
        refund = Refund(
            order_id=order.id,
            ticket_id=ticket.id,
            amount=amount,
            reason=reason,
            status="PENDING",
            tags_confirmed=True,
            requested_by=user.id,
            idempotency_key=idempotency_key,
        )
        order.status = "REFUND_PENDING"
        ticket.status = "ESCALATED"
        ticket.priority = "high"
        db.add(refund)
        db.flush()
        escalation = Escalation(
            ticket_id=ticket.id,
            refund_id=refund.id,
            summary=f"Refund request of ₹{amount:.2f} for {order.order_number or f'order {order.id}'} requires Support Admin approval.",
            priority="high",
        )
        db.add(escalation)
        db.flush()
        message = (
            f"Your ticket ({ticket.id}) has been raised and escalated because the refund exceeds ₹5,000. "
            "A Support Admin will review and approve your request shortly. Keep all necessary original tags "
            "attached and the packaging intact for pickup."
        )
        audit(db, user.id, "refund_escalated", "refund", refund.id, message)
        db.commit()
        db.refresh(refund)
        db.refresh(escalation)
        return refund, escalation, message

    refund = Refund(
        order_id=order.id,
        ticket_id=ticket.id,
        amount=amount,
        reason=reason,
        status="APPROVED",
        tags_confirmed=True,
        requested_by=user.id,
        idempotency_key=idempotency_key,
    )
    order.status = "REFUND_COMPLETED"
    ticket.status = "RESOLVED"
    db.add(refund)
    db.flush()
    message = (
        "Your refund has been automatically approved under the return policy. The ticket is resolved. "
        "Please keep all necessary original tags attached and the packaging intact for pickup."
    )
    audit(db, user.id, "refund_auto_approved", "refund", refund.id, message)
    db.commit()
    db.refresh(refund)
    return refund, None, message


def process_replacement(
    db: Session,
    user: User,
    ticket: Ticket,
    order_id: int | str,
    tags_confirmed: bool,
    reason: str = "Replacement/exchange requested",
) -> tuple[Order | None, str]:
    order = owned_order(db, user, order_id)
    if ticket.customer_id != user.id:
        raise HTTPException(status_code=403, detail="Ticket does not belong to this customer")
    if ticket.order_id not in (None, order.id):
        raise HTTPException(status_code=409, detail="Ticket is linked to a different order")
    ticket.order_id = order.id
    if order.status.upper() != "DELIVERED":
        raise HTTPException(
            status_code=409,
            detail="Only delivered orders can be replaced or exchanged. Keep all necessary original tags attached.",
        )
    if not tags_confirmed:
        return None, TAG_CONFIRMATION_PROMPT
    order.status = "REPLACEMENT_REQUESTED"
    ticket.status = "IN_PROGRESS"
    audit(
        db,
        user.id,
        "replacement_requested",
        "order",
        order.id,
        f"Replacement/exchange requested: {reason[:500]}. Customer confirmed original tags and packaging are intact.",
    )
    db.commit()
    db.refresh(order)
    return order, "Your replacement/exchange request has been submitted. Please keep all necessary original tags attached and the packaging intact."


def review_escalation(
    db: Session,
    admin: User,
    escalation: Escalation,
    decision: str,
    internal_note: str,
) -> Escalation:
    if escalation.decision != "pending":
        raise HTTPException(status_code=409, detail="This escalation has already been reviewed.")
    escalation.decision = decision
    escalation.internal_note = internal_note
    escalation.assigned_to = admin.id
    escalation.updated_at = utcnow()
    refund = db.get(Refund, escalation.refund_id) if escalation.refund_id else None
    ticket = db.get(Ticket, escalation.ticket_id)
    if decision == "approved":
        if refund:
            refund.status = "APPROVED"
            refund.reviewed_by = admin.id
            order = db.get(Order, refund.order_id)
            if order:
                order.status = "REFUND_COMPLETED"
        if ticket:
            ticket.status = "RESOLVED"
    elif decision == "rejected":
        if refund:
            refund.status = "REJECTED"
            refund.reviewed_by = admin.id
            order = db.get(Order, refund.order_id)
            if order:
                order.status = "DELIVERED"
        if ticket:
            ticket.status = "IN_PROGRESS"
    elif ticket:
        ticket.status = "ESCALATED"
    audit(db, admin.id, f"escalation_{decision}", "escalation", escalation.id, internal_note)
    db.commit()
    db.refresh(escalation)
    return escalation
