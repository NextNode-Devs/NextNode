"""Workspace extras over REST (NN-53, #194): meetings, the updates feed and
the confidential switch."""

from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.application.workspace.use_cases import MeetingDraft
from nextnode.infrastructure.container import get_container


class MeetingSerializer(serializers.Serializer):
    title = serializers.CharField(allow_blank=True, max_length=1000)
    url = serializers.CharField(allow_blank=True, max_length=2000)
    kind = serializers.CharField(max_length=10)
    starts_at = serializers.DateTimeField(required=False, allow_null=True)
    days = serializers.ListField(child=serializers.CharField(max_length=5), required=False, max_length=7)
    time = serializers.CharField(required=False, allow_blank=True, max_length=10)


class MeetingsView(APIView):
    """GET: the project's meeting links. POST: the client or Team Lead adds one."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": get_container().workspace.meetings(request.user.actor, project_id)})

    def post(self, request: Request, project_id: int) -> Response:
        body = MeetingSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        added = get_container().workspace.add_meeting(
            request.user.actor, project_id, MeetingDraft(**body.validated_data)
        )
        return Response({"data": added}, status=201)


class MeetingView(APIView):
    def delete(self, request: Request, project_id: int, link_id: int) -> Response:
        return Response(
            {"data": get_container().workspace.remove_meeting(request.user.actor, project_id, link_id)}
        )


class UpdateSerializer(serializers.Serializer):
    body = serializers.CharField(allow_blank=True, max_length=5000)


class UpdatesView(APIView):
    """GET: the updates feed, newest first. POST: anyone on the project posts."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": get_container().workspace.updates(request.user.actor, project_id)})

    def post(self, request: Request, project_id: int) -> Response:
        body = UpdateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        feed = get_container().workspace.post_update(
            request.user.actor, project_id, body.validated_data["body"]
        )
        return Response({"data": feed}, status=201)


class ConfidentialSerializer(serializers.Serializer):
    confidential = serializers.BooleanField()


class ConfidentialView(APIView):
    """The owner switches whether the project is confidential (kept off portfolios)."""

    def put(self, request: Request, project_id: int) -> Response:
        body = ConfidentialSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        saved = get_container().workspace.set_confidential(
            request.user.actor, project_id, body.validated_data["confidential"]
        )
        return Response({"data": saved})
