"""The unified dashboard over REST (A5, #179): one read for the whole page."""

from dataclasses import asdict

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


class DashboardView(APIView):
    def get(self, request: Request) -> Response:
        board = get_container().dashboard.execute(request.user.actor)
        return Response({"data": asdict(board)})
