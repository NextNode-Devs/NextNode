"""Payments (#7, A11 #185): Stripe test-mode payments, their receipts and the
Stripe events already processed. Moved out of ``models.py`` for its 500-line
limit; ``models.py`` imports this module, so ``models.PaymentModel`` still works."""

import uuid

from django.db import models
from django.db.models import Q


class PaymentModel(models.Model):
    """A Stripe test-mode payment (#7). ``project_id`` and ``offer_version_id``
    become foreign keys when the Project (#3) and Offer (#6) models exist."""

    class Type(models.TextChoices):
        DEPOSIT = "deposit"
        FINAL = "final"  # A11: the rest of the total, after final approval

    class Status(models.TextChoices):
        PENDING = "pending"
        COMPLETED = "completed"
        FAILED = "failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project_id = models.BigIntegerField(db_index=True)
    offer_version_id = models.BigIntegerField()
    type = models.CharField(max_length=16, choices=Type.choices)
    amount_cents = models.PositiveIntegerField()
    currency = models.CharField(max_length=3)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    checkout_session_id = models.CharField(max_length=255, unique=True, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    # A11 (#185): read from Stripe when the payment is confirmed; the receipt and fees panel use them.
    stripe_charge_id = models.CharField(max_length=255, blank=True)
    processing_fee_cents = models.PositiveIntegerField(null=True, blank=True)
    method_label = models.CharField(max_length=80, blank=True)  # e.g. "Visa ending 4242"
    refund_status = models.CharField(
        max_length=16, default="none", db_default="none"
    )  # none | pending | refunded
    refund_cents = models.PositiveIntegerField(null=True, blank=True)
    stripe_refund_id = models.CharField(max_length=255, blank=True)
    refunded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "payment"
        constraints = (
            models.UniqueConstraint(
                fields=["project_id"],
                condition=Q(type="deposit", status="completed", deleted_at__isnull=True),
                name="payment_one_completed_deposit_per_project",
            ),
            models.UniqueConstraint(
                fields=["project_id"],
                condition=Q(type="final", status="completed", deleted_at__isnull=True),
                name="payment_one_completed_final_per_project",
            ),
            models.CheckConstraint(condition=Q(amount_cents__gt=0), name="payment_amount_positive"),
            models.CheckConstraint(condition=Q(currency="cad"), name="payment_currency_cad"),
        )

    def __str__(self) -> str:
        return f"{self.type} {self.id} ({self.status})"


class StripeEventModel(models.Model):
    """Every processed Stripe event id, so a redelivered event changes nothing."""

    event_id = models.CharField(max_length=255, primary_key=True)
    type = models.CharField(max_length=100)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "stripe_event"

    def __str__(self) -> str:
        return self.event_id


class ReceiptModel(models.Model):
    """A NextNode receipt for a completed payment (A11). Its number is the
    NextNode signature on the receipt, ``NN-<year>-<6 digits>``, from this row's
    id: unique and in order, issued when Stripe's webhook confirms the payment."""

    payment = models.OneToOneField(PaymentModel, on_delete=models.PROTECT, related_name="receipt")
    number = models.CharField(max_length=20, unique=True)
    issued_at = models.DateTimeField()

    class Meta:
        db_table = "payment_receipt"

    def __str__(self) -> str:
        return self.number
