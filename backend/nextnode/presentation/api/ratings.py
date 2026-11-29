"""Ratings and Team Lead references over REST (A8, #182)."""

from dataclasses import asdict

from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.application.ratings.use_cases import RatingDraft
from nextnode.infrastructure.container import get_container


class DraftSerializer(serializers.Serializer):
    key = serializers.CharField(max_length=40)
    stars = serializers.IntegerField(min_value=-100, max_value=100)
    comment = serializers.CharField(allow_blank=True, required=False, default="", max_length=5000)


class SendSerializer(serializers.Serializer):
    ratings = DraftSerializer(many=True, max_length=20)


class ProjectRatingsView(APIView):
    """GET: who the viewer rates and what they sent. POST: every rating at once, once."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": asdict(get_container().ratings.page(request.user.actor, project_id))})

    def post(self, request: Request, project_id: int) -> Response:
        body = SendSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        drafts = [RatingDraft(**row) for row in body.validated_data["ratings"]]
        page = get_container().ratings.send(request.user.actor, project_id, drafts)
        return Response({"data": asdict(page)}, status=201)


class DeveloperRatingsView(APIView):
    def get(self, request: Request, account_id: int) -> Response:
        return Response({"data": get_container().ratings.summary(request.user.actor, account_id)})


class DeveloperReferencesView(APIView):
    def get(self, request: Request, account_id: int) -> Response:
        return Response({"data": get_container().ratings.references(request.user.actor, account_id)})
