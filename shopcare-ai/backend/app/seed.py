from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .auth import hash_password
from .models import AuditEvent, Escalation, Message, Order, Refund, Ticket, User


DEMO_ORDER_SEEDS = [
    ("ORD-101", "DELIVERED", 2, Decimal("1500.00"), "Wireless Earbuds", "Electronics"),
    ("ORD-102", "DELIVERED", 2, Decimal("8500.00"), "4K Gaming Monitor", "Electronics"),
    ("ORD-103", "DELIVERED", 45, Decimal("2200.00"), "Running Shoes", "Apparel"),
    ("ORD-104", "IN_PROCESS", -3, Decimal("3200.00"), "Mechanical Keyboard", "Electronics"),
    ("ORD-105", "REFUND_COMPLETED", 60, Decimal("2800.00"), "Cotton Winter Jacket", "Apparel"),
    ("ORD-106", "REFUND_PENDING", 2, Decimal("7200.00"), "Air Purifier", "Home"),
    ("ORD-107", "REPLACEMENT_REQUESTED", 40, Decimal("1900.00"), "Trail Backpack", "Apparel"),
    ("ORD-108", "CANCELLED", -1, Decimal("900.00"), "Desk Organizer", "Home"),
]


def _ensure_user(db: Session, name: str, email: str, password: str, role: str) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(name=name, email=email, password_hash=hash_password(password), role=role)
        db.add(user)
        db.flush()
    return user


def _ensure_order(
    db: Session,
    customer: User,
    order_number: str,
    status: str,
    days_from_delivery: int,
    amount: Decimal,
    item_name: str,
    category: str,
) -> Order:
    order = db.scalar(select(Order).where(Order.order_number == order_number))
    if order is None:
        order = Order(
            order_number=order_number,
            customer_id=customer.id,
            status=status,
            delivery_date=date.today() - timedelta(days=days_from_delivery),
            total_amount=amount,
            item_name=item_name,
            category=category,
        )
        db.add(order)
        db.flush()
    return order


def _ticket_for_order(db: Session, customer: User, order: Order, subject: str, status: str) -> Ticket:
    ticket = db.scalar(select(Ticket).where(Ticket.order_id == order.id).order_by(Ticket.id))
    if ticket is None:
        ticket = Ticket(
            customer_id=customer.id,
            order_id=order.id,
            subject=subject,
            description=subject,
            category="refund",
            status=status,
        )
        db.add(ticket)
        db.flush()
    return ticket


def _seed_demo_orders(db: Session, customer: User) -> None:
    orders = [_ensure_order(db, customer, *item) for item in DEMO_ORDER_SEEDS]
    order105 = orders[4]
    if db.scalar(select(Refund.id).where(Refund.order_id == order105.id)) is None:
        ticket = _ticket_for_order(db, customer, order105, "Refund completed for Cotton Winter Jacket", "RESOLVED")
        db.add(Refund(
            order_id=order105.id,
            ticket_id=ticket.id,
            amount=order105.total_amount,
            reason="Demo historical refund",
            status="APPROVED",
            tags_confirmed=True,
            requested_by=customer.id,
            idempotency_key="seed:refund:ORD-105",
        ))

    order106 = orders[5]
    if order106.status == "REFUND_PENDING" and db.scalar(select(Refund.id).where(Refund.order_id == order106.id)) is None:
        ticket = _ticket_for_order(db, customer, order106, "Admin review for Air Purifier refund", "ESCALATED")
        refund = Refund(
            order_id=order106.id,
            ticket_id=ticket.id,
            amount=order106.total_amount,
            reason="Demo high-value refund awaiting review",
            status="PENDING",
            tags_confirmed=True,
            requested_by=customer.id,
            idempotency_key="seed:refund:ORD-106",
        )
        db.add(refund)
        db.flush()
        db.add(Escalation(
            ticket_id=ticket.id,
            refund_id=refund.id,
            summary="Demo high-value refund awaiting Support Admin approval.",
            priority="high",
        ))


def seed_data(db: Session) -> None:
    for order in db.scalars(select(Order).where(Order.order_number.is_(None))):
        order.order_number = f"LEGACY-{order.id}"

    customer = _ensure_user(db, "Demo Customer", "customer@shopcare.local", "Customer123!", "customer")
    _ensure_user(db, "ShopCare Support", "support@shopcare.local", "Support123!", "admin")
    demo_customer = _ensure_user(db, "Demo Customer", "customer@demo.com", "Customer123!", "customer")
    _ensure_user(db, "Demo Customer Two", "customer2@demo.com", "Customer123!", "customer")
    _ensure_user(db, "ShopCare Admin", "admin@demo.com", "Admin123!", "admin")
    db.flush()

    if db.scalar(select(Order.id).where(Order.customer_id == customer.id)) is None:
        recent = _ensure_order(db, customer, "LEGACY-DEMO-1", "DELIVERED", 5, Decimal("2499.00"), "Wireless Headphones", "Electronics")
        old = _ensure_order(db, customer, "LEGACY-DEMO-2", "DELIVERED", 60, Decimal("7999.00"), "Smart Watch", "Electronics")
        ticket = Ticket(customer_id=customer.id, order_id=recent.id, subject="Need help with my headphones", description="The headphones are not pairing with my phone.", category="product")
        db.add(ticket)
        db.flush()
        db.add(Escalation(ticket_id=ticket.id, summary="Demo escalation awaiting support review.", priority="normal"))

    _seed_demo_orders(db, demo_customer)
    _ensure_order(db, _ensure_user(db, "Demo Customer Two", "customer2@demo.com", "Customer123!", "customer"), "ORD-201", "DELIVERED", 1, Decimal("1200.00"), "Ceramic Table Lamp", "Home")
    db.commit()


def reset_demo_data(db: Session, actor: User) -> bool:
    if actor.email not in {"customer@demo.com", "admin@demo.com"}:
        return False

    customer = db.scalar(select(User).where(User.email == "customer@demo.com"))
    if customer is None:
        return False

    order_ids = list(db.scalars(select(Order.id).where(Order.customer_id == customer.id)))
    ticket_ids = list(db.scalars(select(Ticket.id).where(Ticket.customer_id == customer.id)))
    if ticket_ids:
        db.execute(delete(Escalation).where(Escalation.ticket_id.in_(ticket_ids)))
        db.execute(delete(Message).where(Message.ticket_id.in_(ticket_ids)))
        db.execute(delete(Ticket).where(Ticket.id.in_(ticket_ids)))
    if order_ids:
        db.execute(delete(Refund).where(Refund.order_id.in_(order_ids)))

    orders = {
        order.order_number: order
        for order in db.scalars(select(Order).where(Order.customer_id == customer.id))
    }
    for order_number, status, days_from_delivery, amount, item_name, category in DEMO_ORDER_SEEDS:
        order = orders.get(order_number)
        if order is None:
            order = Order(order_number=order_number, customer_id=customer.id)
            db.add(order)
        order.status = status
        order.delivery_date = date.today() - timedelta(days=days_from_delivery)
        order.total_amount = amount
        order.item_name = item_name
        order.category = category

    db.flush()
    seed_data(db)
    db.add(AuditEvent(
        actor_id=actor.id,
        action="demo_data_reset",
        entity_type="user",
        entity_id=customer.id,
        details="Seeded demo customer orders, refunds, and tickets were restored.",
    ))
    db.commit()
    return True
