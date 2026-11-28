"""Developer matches for Hire Devs over REST (A6, #180). The Team Lead only."""

from dataclasses import asdict

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


class DeveloperMatchesView(APIView):
    """``?q=&skills=a,b&available=true&new_talent=true``, the directory's filters plus new talent."""

    def get(self, request: Request, project_id: int) -> Response:
        params = request.query_params
        matches = get_container().developer_matches.execute(
            request.user.actor,
            project_id,
            q=params.get("q"),
            skills=params.get("skills"),
            available=params.get("available"),
            new_talent=params.get("new_talent"),
        )
        return Response({"data": asdict(matches)})
