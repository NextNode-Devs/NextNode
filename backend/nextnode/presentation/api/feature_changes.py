"""Feature changes after signing over REST (NN-46, #189).

Serializers check transport only; who may propose or decide, and when, is the
domain's, so a request that skips the UI gets the same answer.
"""

from dataclasses import asdict

from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.domain.feature_changes import FeatureChangeKind
from nextnode.infrastructure.container import get_container


class ProposeSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=[k.value for k in FeatureChangeKind])
    text = serializers.CharField(max_length=5000, allow_blank=True)


class DeclineSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=5000, allow_blank=True)


class FeatureChangesView(APIView):
    """GET the Features tab; POST a new change (the client)."""

    def get(self, request: Request, project_id: int) -> Response:
        board = get_container().get_feature_board.execute(request.user.actor, project_id)
        return Response({"data": asdict(board)})

    def post(self, request: Request, project_id: int) -> Response:
        body = ProposeSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        change = get_container().propose_feature_change.execute(
            request.user.actor, project_id, FeatureChangeKind(data["kind"]), data["text"]
        )
        return Response({"data": asdict(change)}, status=201)


class OpenFeatureChangeView(APIView):
    """The viewer opened the card: it is no longer "New" for them."""

    def post(self, request: Request, change_id: int) -> Response:
        change = get_container().open_feature_change.execute(request.user.actor, change_id)
        return Response({"data": asdict(change)})


class AcceptFeatureChangeView(APIView):
    def post(self, request: Request, change_id: int) -> Response:
        change = get_container().accept_feature_change.execute(request.user.actor, change_id)
        return Response({"data": asdict(change)})


class DeclineFeatureChangeView(APIView):
    def post(self, request: Request, change_id: int) -> Response:
        body = DeclineSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        change = get_container().decline_feature_change.execute(
            request.user.actor, change_id, body.validated_data["reason"]
        )
        return Response({"data": asdict(change)})
