"""Finishing a client project over REST (A7, #181)."""

from dataclasses import asdict

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


class ClosingView(APIView):
    """Where the project is in finishing (the client, the Team Lead and members)."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": asdict(get_container().project_closing.get(request.user.actor, project_id))})


class FinalApprovalView(APIView):
    """The client's final approval: the project and team are archived in one step."""

    def post(self, request: Request, project_id: int) -> Response:
        closing = get_container().project_closing.approve(request.user.actor, project_id)
        return Response({"data": asdict(closing)})


class ShippedProjectsView(APIView):
    """A developer's "Shipped projects"; never a confidential one."""

    def get(self, request: Request, account_id: int) -> Response:
        shipped = get_container().project_closing.shipped(request.user.actor, account_id)
        return Response({"data": asdict(shipped)})
