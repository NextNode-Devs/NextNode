"""The Payment entity (class diagram: Payment, PaymentType).

A Stripe test-mode deposit (#7) and, after final approval, the final payment
(A11, #185), each with its status. NextNode holds no funds: no escrow,
custody, transfers or payouts. A refund returns the deposit minus Stripe's
processing fee, which Stripe keeps; only a verified webhook confirms it.
Every completed payment gets a NextNode receipt, numbered ``NN-<year>-<6 digits>``.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from nextnode.domain.errors import DomainError, InvalidStateTransitionError


class PaymentType(StrEnum):
    DEPOSIT = "deposit"
    FINAL = "final"  # A11: the rest of the total, paid after final approval


class RefundStatus(StrEnum):
    NONE = "none"
    PENDING = "pending"  # asked of Stripe; waiting for its webhook
    REFUNDED = "refunded"


RECEIPT_PREFIX = "NN"  # NextNode's signature on every receipt


def receipt_number(sequence: int, year: int) -> str:
    """``NN-2026-000123``: unique and in order (the sequence is the receipt row's id)."""
    return f"{RECEIPT_PREFIX}-{year}-{sequence:06d}"


class PaymentStatus(StrEnum):
    PENDING = "pending"
    COMPLETED = "completed"
    FAILED = "failed"


class PaymentMismatchError(DomainError):
    """A payment event does not describe the payment it names."""

    code = "PAYMENT_MISMATCH"


@dataclass
class Payment:
    id: UUID
    project_id: int
    offer_version_id: int
    type: PaymentType
    amount_cents: int
    currency: str
    status: PaymentStatus = PaymentStatus.PENDING
    checkout_session_id: str | None = None
    completed_at: datetime | None = None
    # A11: read from Stripe once the payment is confirmed.
    stripe_charge_id: str = ""
    processing_fee_cents: int | None = None
    method_label: str = ""
    refund_status: RefundStatus = RefundStatus.NONE
    refund_cents: int | None = None
    stripe_refund_id: str = ""
    refunded_at: datetime | None = None
    receipt_number: str | None = None
    receipt_issued_at: datetime | None = None

    def ensure_matches(self, *, amount_cents: int, currency: str, checkout_session_id: str) -> None:
        if amount_cents != self.amount_cents or currency.lower() != self.currency:
            raise PaymentMismatchError("The paid amount or currency does not match this payment.")
        if self.checkout_session_id and checkout_session_id != self.checkout_session_id:
            raise PaymentMismatchError("The checkout session does not belong to this payment.")

    def complete(self, at: datetime) -> None:
        """Confirmed by a verified webhook. A completed payment is a receipt:
        it is never edited again."""
        if self.status is PaymentStatus.COMPLETED:
            return
        if self.status is not PaymentStatus.PENDING:
            raise InvalidStateTransitionError(f"A {self.status} payment cannot be completed.")
        self.status = PaymentStatus.COMPLETED
        self.completed_at = at

    def fail(self) -> None:
        if self.status is PaymentStatus.FAILED:
            return
        if self.status is not PaymentStatus.PENDING:
            raise InvalidStateTransitionError(f"A {self.status} payment cannot fail.")
        self.status = PaymentStatus.FAILED

    @property
    def counts_as_paid(self) -> bool:
        """Confirmed by Stripe and not given back. A refund counts once Stripe confirms it."""
        return self.status is PaymentStatus.COMPLETED and self.refund_status is not RefundStatus.REFUNDED

    # --- refunds (A11) ------------------------------------------------------------------------

    def refund_amount(self) -> int:
        """What the client gets back: the amount minus Stripe's processing fee."""
        if self.processing_fee_cents is None:
            raise InvalidStateTransitionError(
                "Stripe's fee for this payment isn't known yet. Try again in a minute."
            )
        return max(0, self.amount_cents - self.processing_fee_cents)

    def request_refund(self, refund_id: str) -> None:
        if self.type is not PaymentType.DEPOSIT or self.status is not PaymentStatus.COMPLETED:
            raise InvalidStateTransitionError("Only a paid deposit can be refunded.")
        if self.refund_status is not RefundStatus.NONE:
            raise InvalidStateTransitionError("A refund for this deposit has already been requested.")
        self.refund_cents = self.refund_amount()
        self.stripe_refund_id = refund_id
        self.refund_status = RefundStatus.PENDING

    def confirm_refund(self, at: datetime) -> None:
        """Confirmed by a verified webhook only."""
        if self.refund_status is RefundStatus.REFUNDED:
            return
        if self.refund_status is not RefundStatus.PENDING:
            raise InvalidStateTransitionError("No refund was requested for this payment.")
        self.refund_status = RefundStatus.REFUNDED
        self.refunded_at = at
