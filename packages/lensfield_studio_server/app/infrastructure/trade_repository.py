"""Trading accounts and trade journal tables. Times are local to Asia/Shanghai."""

from sqlalchemy import (
    JSON, Boolean, Column, Date, DateTime, ForeignKey, Index, Integer, LargeBinary, Numeric,
    String, Table, Text,
)

from app.infrastructure.kline_repository import metadata

trade_accounts = Table(
    "trade_accounts", metadata,
    Column("id", Integer, primary_key=True),
    Column("name", String(100), nullable=False),
    Column("account", String(128), nullable=False, unique=True),
    Column("password_encrypted", LargeBinary, nullable=False),
    Column("capital", Numeric(20, 2)),
    Column("volatility_ratio", Numeric(10, 2)),
    Column("is_default", Boolean, nullable=False, server_default="0"),
)

trade_records = Table(
    "trade_records", metadata,
    Column("id", Integer, primary_key=True),
    Column("account_id", ForeignKey("trade_accounts.id", ondelete="RESTRICT"), nullable=False),
    Column("contract", String(95), nullable=False),
    Column("lots", Integer, nullable=False),
    Column("direction", String(5), nullable=False),
    Column("open_time", DateTime, nullable=False),
    Column("open_price", Numeric(20, 2), nullable=False),
    Column("close_time", DateTime),
    Column("close_price", Numeric(20, 2)),
    Column("fee", Numeric(20, 2), nullable=False),
    Column("profit", Numeric(20, 2)),
    Column("open_reason", Text, nullable=False),
    Column("close_reason", Text, nullable=False),
    Column("reflection", Text, nullable=False),
    Column("tags", JSON, nullable=False),
    Column("screenshots", JSON, nullable=False),
    Index("ix_trade_records_account_open", "account_id", "open_time", "id"),
)

review_journals = Table(
    "review_journals", metadata,
    Column("day", Date, primary_key=True),
    Column("trade_ids", JSON, nullable=False),
    Column("missed", JSON, nullable=False),
    Column("restrained", JSON, nullable=False),
    Column("discipline", Text, nullable=False),
    Column("conclusion", Text, nullable=False),
)
