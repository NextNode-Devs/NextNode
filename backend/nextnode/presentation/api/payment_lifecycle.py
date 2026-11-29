"""Payments after the deposit over REST (A11, #185): the payments page with
NextNode receipts, the final payment checkout, and cancel-and-refund. Every
status change still comes only from Stripe's verified webhook."""

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


class ProjectPaymentsView(APIView):
    """Totals, the schedule, Stripe's fees and (for the client) NextNode receipts."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": get_container().payment_lifecycle.page(request.user.actor, project_id)})


class FinalCheckoutView(APIView):
    """The client opens Stripe Checkout (test mode) for the final payment."""

    def post(self, request: Request, project_id: int) -> Response:
        checkout = get_container().payment_lifecycle.start_final_checkout(request.user.actor, project_id)
        return Response({"data": checkout}, status=201)


class CancelProjectView(APIView):
    """The client cancels: the deposit minus Stripe's fee is refunded and the project closes."""

    def post(self, request: Request, project_id: int) -> Response:
        return Response({"data": get_container().payment_lifecycle.cancel(request.user.actor, project_id)})
