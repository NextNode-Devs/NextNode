"""Django adapters for the payment ports. ORM models never leave this module."""

from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime
from uuid import UUID

from django.db import IntegrityError, transaction

from nextnode.domain.payments import Payment, PaymentStatus, PaymentType, RefundStatus, receipt_number
from nextnode.infrastructure.persistence.payment_models import PaymentModel, ReceiptModel, StripeEventModel


def _to_entity(row: PaymentModel) -> Payment:
    return Payment(
        id=row.id,
        project_id=row.project_id,
        offer_version_id=row.offer_version_id,
        type=PaymentType(row.type),
        amount_cents=row.amount_cents,
        currency=row.currency,
        status=PaymentStatus(row.status),
        checkout_session_id=row.checkout_session_id,
        completed_at=row.completed_at,
        stripe_charge_id=row.stripe_charge_id,
        processing_fee_cents=row.processing_fee_cents,
        method_label=row.method_label,
        refund_status=RefundStatus(row.refund_status),
        refund_cents=row.refund_cents,
        stripe_refund_id=row.stripe_refund_id,
        refunded_at=row.refunded_at,
        receipt_number=receipt.number if (receipt := getattr(row, "receipt", None)) else None,
        receipt_issued_at=receipt.issued_at if receipt else None,
    )


def _rows():
    return PaymentModel.objects.select_related("receipt").filter(deleted_at__isnull=True)


class _A11Queries:
    def current(self, project_id: int, payment_type: PaymentType) -> Payment | None:
        rows = _rows().filter(project_id=project_id, type=payment_type.value)
        row = (
            rows.filter(status=PaymentModel.Status.COMPLETED).first() or rows.order_by("-created_at").first()
        )
        return _to_entity(row) if row else None

    def has_other_completed(self, project_id: int, payment_type: PaymentType, exclude: UUID) -> bool:
        rows = _rows().filter(
            project_id=project_id, type=payment_type.value, status=PaymentModel.Status.COMPLETED
        )
        return rows.exclude(id=exclude).exists()

    def for_project(self, project_id: int) -> list[Payment]:
        return [_to_entity(row) for row in _rows().filter(project_id=project_id).order_by("created_at")]

    def issue_receipt(self, payment: Payment, at: datetime) -> None:
        if ReceiptModel.objects.filter(payment_id=payment.id).exists():
            return
        row = ReceiptModel.objects.create(
            payment_id=payment.id, number=f"pending-{payment.id.hex[:12]}", issued_at=at
        )
        row.number = receipt_number(row.id, at.year)
        row.save(update_fields=["number"])
        payment.receipt_number, payment.receipt_issued_at = row.number, at


class DjangoPaymentRepository(_A11Queries):  # A11 queries kept apart for readability
    def get_for_update(self, payment_id: UUID) -> Payment | None:
        row = (
            PaymentModel.objects.select_for_update(of=("self",))
            .select_related("receipt")
            .filter(id=payment_id, deleted_at__isnull=True)
            .first()
        )
        return _to_entity(row) if row else None

    def save(self, payment: Payment) -> None:
        PaymentModel.objects.update_or_create(
            id=payment.id,
            defaults={
                "project_id": payment.project_id,
                "offer_version_id": payment.offer_version_id,
                "type": payment.type.value,
                "amount_cents": payment.amount_cents,
                "currency": payment.currency,
                "status": payment.status.value,
                "checkout_session_id": payment.checkout_session_id,
                "completed_at": payment.completed_at,
                "stripe_charge_id": payment.stripe_charge_id,
                "processing_fee_cents": payment.processing_fee_cents,
                "method_label": payment.method_label,
                "refund_status": payment.refund_status.value,
                "refund_cents": payment.refund_cents,
                "stripe_refund_id": payment.stripe_refund_id,
                "refunded_at": payment.refunded_at,
            },
        )

    def has_other_completed_deposit(self, project_id: int, exclude: UUID) -> bool:
        return (
            PaymentModel.objects.filter(
                project_id=project_id,
                type=PaymentModel.Type.DEPOSIT,
                status=PaymentModel.Status.COMPLETED,
                deleted_at__isnull=True,
            )
            .exclude(id=exclude)
            .exists()
        )

    def current_deposit(self, project_id: int) -> Payment | None:
        rows = PaymentModel.objects.filter(
            project_id=project_id, type=PaymentModel.Type.DEPOSIT, deleted_at__isnull=True
        )
        row = (
            rows.filter(status=PaymentModel.Status.COMPLETED).first() or rows.order_by("-created_at").first()
        )
        return _to_entity(row) if row else None


class DjangoWebhookEventLog:
    def record(self, event_id: str, event_type: str) -> bool:
        try:
            with transaction.atomic():
                StripeEventModel.objects.create(event_id=event_id, type=event_type)
        except IntegrityError:
            return False
        return True


class DjangoUnitOfWork:
    @contextmanager
    def atomic(self) -> Iterator[None]:
        with transaction.atomic():
            yield
