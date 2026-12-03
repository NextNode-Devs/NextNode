"""Client stars over REST (NN-44, #187): POST stars, DELETE unstars."""

from dataclasses import asdict

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


class ProjectStarView(APIView):
    def post(self, request: Request, project_id: int) -> Response:
        return Response({"data": asdict(get_container().stars.star(request.user.actor, project_id))})

    def delete(self, request: Request, project_id: int) -> Response:
        return Response({"data": asdict(get_container().stars.unstar(request.user.actor, project_id))})
