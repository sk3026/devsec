from sqlalchemy import create_engine, inspect, text
from sqlalchemy import event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings


connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, connect_args=connect_args, pool_pre_ping=True)
if settings.database_url.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def enable_sqlite_foreign_keys(connection, _):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def initialize_schema() -> None:
    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        order_columns = {column["name"] for column in inspect(connection).get_columns("orders")}
        if "order_number" not in order_columns:
            connection.execute(text("ALTER TABLE orders ADD COLUMN order_number VARCHAR(30)"))
        refund_columns = {column["name"] for column in inspect(connection).get_columns("refunds")}
        if "tags_confirmed" not in refund_columns:
            default = "FALSE" if engine.dialect.name == "postgresql" else "0"
            connection.execute(text(f"ALTER TABLE refunds ADD COLUMN tags_confirmed BOOLEAN NOT NULL DEFAULT {default}"))
        connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_orders_order_number ON orders (order_number)"))
        connection.execute(text("UPDATE orders SET status = UPPER(status)"))
        connection.execute(text(
            "UPDATE refunds SET status = CASE LOWER(status) "
            "WHEN 'pending_review' THEN 'PENDING' "
            "WHEN 'approved' THEN 'APPROVED' "
            "WHEN 'rejected' THEN 'REJECTED' "
            "ELSE UPPER(status) END"
        ))
        connection.execute(text("UPDATE tickets SET status = UPPER(status)"))
