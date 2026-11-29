"""Payments after the deposit (A11, #185; NN-37 #96; Team Lead decisions of 28 Nov 2026).

- **Payments page:** every payment with its NextNode receipt (``NN-<year>-<n>``),
  Stripe's processing fee and the card used; totals; what the client can do.
- **Final payment:** after the client's final approval (A7), the rest of the
  total through Stripe Checkout (test mode), confirmed only by the webhook.
- **Cancel and refund:** before the client's chosen milestone (1 or 2) is
  approved, the client may cancel. Stripe refunds the deposit minus its
  processing fee (confirmed by webhook), and the project closes: the team is
  archived, the chat read-only, no portfolio entries.

The running integration holds no funds and makes no payouts. Holding the
deposit until the chosen milestone, and releasing it to the team, stay a
*planned* flow: ``held`` and ``released`` describe that plan and the page
says so (``holding_is_planned``).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID, uuid4

from nextnode.application.closing.ports import ClosingStore
from nextnode.application.conversations.ports import Clock
from nextnode.application.milestones.ports import MilestoneStore
from nextnode.application.milestones.use_cases import role_of
from nextnode.application.payments.ports import CheckoutRequest, PaymentGateway, PaymentRepository
from nextnode.application.ports import Actor, Notification, NotificationCategory, NotificationSender
from nextnode.application.projects.ports import ProjectRecord, ProjectRepository, UnitOfWork
from nextnode.application.start_gate.ports import OfferRepository, WorkspaceChats
from nextnode.domain.errors import ConflictError, ForbiddenError, InvalidStateTransitionError, NotFoundError
from nextnode.domain.payments import CURRENCY, Payment, PaymentStatus, PaymentType, RefundStatus
from nextnode.domain.projects import ProjectStatus
from nextnode.domain.start_gate import MilestoneStatus, accepted_offer

PROJECT_NOT_FOUND = "We couldn't find that project."
CANCELLED_CHAT = "The client cancelled the project. This chat is kept, read-only."


@dataclass(frozen=True)
class PaymentsDeps:
    projects: ProjectRepository
    offers: OfferRepository
    milestones: MilestoneStore
    closing: ClosingStore
    payments: PaymentRepository
    gateway: PaymentGateway
    workspace: WorkspaceChats
    close_conversation: Callable[[UUID, str], bool]
    notifications: NotificationSender
    clock: Clock
    uow: UnitOfWork
    frontend_origin: str
    on_team_change: Callable[[int], None] | None = None  # #199: a cancelled project's repository access ends


def _receipt(payment: Payment, title: str) -> dict | None:
    if payment.receipt_number is None or payment.receipt_issued_at is None:
        return None
    kind = "Deposit" if payment.type is PaymentType.DEPOSIT else "Final payment"
    return {
        "number": payment.receipt_number,  # NextNode's signature: NN-<year>-<6 digits>
        "issued_by": "NextNode",
        "issued_at": payment.receipt_issued_at.isoformat(),
        "description": f"{kind}: {title}",
        "method_label": payment.method_label or "Card",
        "amount_cents": payment.amount_cents,
        "currency": CURRENCY.upper(),
        "stripe_test_mode": True,
    }


class Payments:
    def __init__(self, deps: PaymentsDeps) -> None:
        self._d = deps

    def _load(self, actor: Actor, project_id: int, *, lock: bool = False) -> tuple[ProjectRecord, str]:
        record = (self._d.projects.get_for_update if lock else self._d.projects.get)(project_id)
        role = role_of(record, actor) if record else None
        if record is None or role is None or not record.project.is_client_project:
            raise NotFoundError(PROJECT_NOT_FOUND)
        return record, role

    def _release(self, project_id: int) -> tuple[int | None, str | None]:
        """The deposit's release milestone (1 or 2) and when the client approved it."""
        offer = accepted_offer(self._d.offers.for_project(project_id))
        chosen = offer.deposit_release_milestone if offer else None
        if chosen is None:
            return None, None
        milestone = next(
            (m for m in self._d.milestones.accepted_plan(project_id) if m.sequence == chosen), None
        )
        approved = milestone is not None and milestone.status is MilestoneStatus.COMPLETED
        return chosen, milestone.approved_at.isoformat() if approved and milestone.approved_at else None

    def _can_cancel(self, record: ProjectRecord, deposit: Payment | None) -> bool:
        assert record.project.id is not None
        _, released = self._release(record.project.id)
        return (
            record.project.status is ProjectStatus.IN_PROGRESS
            and deposit is not None
            and deposit.status is PaymentStatus.COMPLETED
            and deposit.refund_status is RefundStatus.NONE
            and released is None
        )

    # --- the payments page ----------------------------------------------------------------------

    def page(self, actor: Actor, project_id: int) -> dict:
        record, role = self._load(actor, project_id)
        d, client = self._d, role == "client"
        title = record.project.details.title
        offer = accepted_offer(d.offers.for_project(project_id))
        all_payments = d.payments.for_project(project_id)
        deposit = next(
            (
                p
                for p in all_payments
                if p.type is PaymentType.DEPOSIT and p.status is PaymentStatus.COMPLETED
            ),
            None,
        )
        final = next(
            (p for p in all_payments if p.type is PaymentType.FINAL and p.status is PaymentStatus.COMPLETED),
            None,
        )
        approval = d.closing.final_approval(project_id)
        chosen, released_at = self._release(project_id)

        items = []
        if deposit is not None:
            refunded = deposit.refund_status is RefundStatus.REFUNDED
            state = "refunded" if refunded else ("released" if released_at else "held")
            items.append(self._item(deposit, "deposit", chosen, state, released_at, title, client))
        if approval is not None:
            if final is not None:
                items.append(
                    self._item(
                        final,
                        "final",
                        None,
                        "released",
                        final.completed_at.isoformat() if final.completed_at else None,
                        title,
                        client,
                    )
                )
            else:
                items.append(
                    {
                        "id": None,
                        "kind": "final",
                        "release_milestone": None,
                        "amount_cents": approval.final_payment_cents,
                        "currency": "CAD",
                        "state": "due",
                        "processing_fee_cents": None,
                        "paid_at": None,
                        "released_at": None,
                        "refunded_at": None,
                        "refund_status": "none",
                        "refund_cents": None,
                        "receipt": None,
                    }
                )
        paid = sum(i["amount_cents"] for i in items if i["state"] in ("held", "released"))
        refund_preview = (
            deposit.refund_amount() if deposit and deposit.processing_fee_cents is not None else None
        )
        return {
            "project_id": project_id,
            "viewer_role": role,
            "currency": "CAD",
            "total_cents": offer.terms.total_cents if offer else 0,
            "paid_cents": paid,
            "due_cents": sum(i["amount_cents"] for i in items if i["state"] == "due"),
            "payments": items,
            "holding_is_planned": True,  # NextNode holds no funds; held/released describe the plan
            "nextnode_fee_cents": 0,  # NextNode charges no fee; a refund costs only Stripe's fee
            "can_cancel": client and self._can_cancel(record, deposit),
            "refund_preview_cents": refund_preview if client else None,
            "can_pay_final": client and approval is not None and final is None,
        }

    @staticmethod
    def _item(
        p: Payment, kind: str, chosen: int | None, state: str, released: str | None, title: str, client: bool
    ) -> dict:
        return {
            "id": str(p.id),
            "kind": kind,
            "release_milestone": chosen,
            "amount_cents": p.amount_cents,
            "currency": "CAD",
            "state": state,
            "processing_fee_cents": p.processing_fee_cents,
            "paid_at": p.completed_at.isoformat() if p.completed_at else None,
            "released_at": released,
            "refunded_at": p.refunded_at.isoformat() if p.refunded_at else None,
            "refund_status": p.refund_status.value,
            "refund_cents": p.refund_cents,
            "receipt": _receipt(p, title) if client else None,  # receipts are the client's
        }

    # --- the final payment -------------------------------------------------------------------------

    def start_final_checkout(self, actor: Actor, project_id: int) -> dict:
        d = self._d
        with d.uow.atomic():
            record, role = self._load(actor, project_id, lock=True)
            if role != "client":
                raise ForbiddenError("Only the client pays the final payment.")
            approval = d.closing.final_approval(project_id)
            if approval is None:
                raise InvalidStateTransitionError("The final payment is due once you give final approval.")
            current = d.payments.current(project_id, PaymentType.FINAL)
            if current is not None and current.status is PaymentStatus.COMPLETED:
                raise ConflictError("The final payment is already paid.")
            if (
                current is not None
                and current.status is PaymentStatus.PENDING
                and current.checkout_session_id
            ):
                session = d.gateway.retrieve_checkout_session(current.checkout_session_id)
                if session.status == "open":
                    return {
                        "checkout_url": session.url,
                        "payment_id": str(current.id),
                        "amount_cents": current.amount_cents,
                    }
                current.fail()
                d.payments.save(current)
            offer = accepted_offer(d.offers.for_project(project_id))
            assert offer is not None and offer.id is not None
            payment = Payment(
                uuid4(), project_id, offer.id, PaymentType.FINAL, approval.final_payment_cents, CURRENCY
            )
            base = f"{d.frontend_origin.rstrip('/')}/projects/{project_id}/payments"
            session = d.gateway.create_checkout_session(
                CheckoutRequest(
                    payment_id=payment.id,
                    amount_cents=payment.amount_cents,
                    currency=CURRENCY,
                    description=f"Final payment: {record.project.details.title}"[:200],
                    success_url=f"{base}?paid={{CHECKOUT_SESSION_ID}}",
                    cancel_url=f"{base}?cancelled=1",
                )
            )
            payment.checkout_session_id = session.id
            d.payments.save(payment)
        return {
            "checkout_url": session.url,
            "payment_id": str(payment.id),
            "amount_cents": payment.amount_cents,
        }

    # --- cancel and refund ----------------------------------------------------------------------------

    def cancel(self, actor: Actor, project_id: int) -> dict:
        """Before the chosen milestone is approved: the deposit minus Stripe's fee
        goes back, and the project closes."""
        d = self._d
        with d.uow.atomic():
            record, role = self._load(actor, project_id, lock=True)
            if role != "client":
                raise ForbiddenError("Only the client can cancel the project.")
            deposit = d.payments.current(project_id, PaymentType.DEPOSIT)
            if not self._can_cancel(record, deposit):
                raise ConflictError(
                    "The project can be cancelled with a refund only while it's under way and before "
                    "the milestone you chose to release the deposit is approved."
                )
            assert deposit is not None
            payment = d.payments.get_for_update(deposit.id)
            assert payment is not None
            if payment.processing_fee_cents is None and payment.checkout_session_id:
                details = d.gateway.charge_details(payment.checkout_session_id, payment.amount_cents)
                payment.stripe_charge_id, payment.processing_fee_cents = details.charge_id, details.fee_cents
                payment.method_label = payment.method_label or details.method_label
            if not payment.stripe_charge_id:
                raise ConflictError("Stripe hasn't confirmed this charge yet. Try again in a minute.")
            refund_id = d.gateway.refund(payment.id, payment.stripe_charge_id, payment.refund_amount())
            payment.request_refund(refund_id)
            d.payments.save(payment)
            d.projects.save(record.project.cancel())
            d.projects.save_team(record.team.archive())
            if d.on_team_change is not None:
                d.on_team_change(project_id)
            chat = d.workspace.conversation_id_for(project_id)
            if chat is not None:
                d.close_conversation(UUID(chat), CANCELLED_CHAT)
            title = record.project.details.title
            for person in {record.team.lead_account_id, *record.team.member_account_ids} - {None}:
                assert person is not None
                d.notifications.send(
                    Notification(
                        person,
                        NotificationCategory.PAYMENTS,
                        "project_cancelled",
                        "The client cancelled the project",
                        f"{title} is closed. The deposit is being refunded to the client.",
                        f"/projects/{project_id}",
                    )
                )
        return self.page(actor, project_id)
