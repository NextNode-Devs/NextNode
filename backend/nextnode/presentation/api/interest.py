"""Interest requests and project handover over REST (NN-43, #186).

The contract others build on (docs/backlog-phase-3.md):
``POST /api/projects/{id}/interest/``, ``POST /api/interest/{id}/accept/``,
``POST /api/projects/{id}/handover/``, ``POST /api/handovers/{id}/accept/``.
"""

from dataclasses import asdict

from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


class SendSerializer(serializers.Serializer):
    developer_account_id = serializers.IntegerField(min_value=1)
    message = serializers.CharField(max_length=5000, allow_blank=True, trim_whitespace=False)


class HandOverSerializer(serializers.Serializer):
    interest_id = serializers.IntegerField(min_value=1)
    price_cents = serializers.IntegerField(min_value=0, max_value=2_000_000_000)


def _ok(view: object, status: int = 200) -> Response:
    return Response({"data": asdict(view)}, status=status)  # type: ignore[call-overload]


class ProjectInterestView(APIView):
    """GET: the "Interested" card for the viewer. POST: a client sends a request."""

    def get(self, request: Request, project_id: int) -> Response:
        return _ok(get_container().interest.panel(request.user.actor, project_id))

    def post(self, request: Request, project_id: int) -> Response:
        body = SendSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        sent = get_container().interest.send(
            request.user.actor,
            project_id,
            body.validated_data["developer_account_id"],
            body.validated_data["message"],
        )
        return _ok(sent, 201)


class InterestDetailView(APIView):
    def get(self, request: Request, interest_id: int) -> Response:
        return _ok(get_container().interest.get(request.user.actor, interest_id))


class AcceptInterestView(APIView):
    def post(self, request: Request, interest_id: int) -> Response:
        return _ok(get_container().interest.accept(request.user.actor, interest_id))


class DeclineInterestView(APIView):
    def post(self, request: Request, interest_id: int) -> Response:
        return _ok(get_container().interest.decline(request.user.actor, interest_id))


class RequestLeadView(APIView):
    def post(self, request: Request, interest_id: int) -> Response:
        return _ok(get_container().interest.request_lead(request.user.actor, interest_id))


class HandOverView(APIView):
    def post(self, request: Request, project_id: int) -> Response:
        body = HandOverSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        offered = get_container().interest.hand_over(
            request.user.actor,
            project_id,
            body.validated_data["interest_id"],
            body.validated_data["price_cents"],
        )
        return _ok(offered, 201)


class AcceptHandoverView(APIView):
    def post(self, request: Request, handover_id: int) -> Response:
        return _ok(get_container().interest.accept_handover(request.user.actor, handover_id))


class DeclineHandoverView(APIView):
    def post(self, request: Request, handover_id: int) -> Response:
        return _ok(get_container().interest.decline_handover(request.user.actor, handover_id))


class WithdrawHandoverView(APIView):
    def post(self, request: Request, handover_id: int) -> Response:
        return _ok(get_container().interest.withdraw_handover(request.user.actor, handover_id))
