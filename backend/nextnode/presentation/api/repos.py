"""Project repositories through the NextNode GitHub App over REST (#199)."""

from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


def _repos():
    return get_container().repos


class RepositorySerializer(serializers.Serializer):
    name = serializers.CharField(required=False, allow_blank=True, max_length=200)
    private = serializers.BooleanField(required=False, default=True)
    full_name = serializers.CharField(required=False, allow_blank=True, max_length=200)


class RepositoryView(APIView):
    """GET: the Repository page. POST: the Team Lead creates it from the NextNode
    template (client organisations) or connects one (personal accounts)."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": _repos().views.page(request.user.actor, project_id)})

    def post(self, request: Request, project_id: int) -> Response:
        body = RepositorySerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        commands = _repos().commands
        if data.get("full_name"):
            commands.connect_repository(request.user.actor, project_id, data["full_name"])
        else:
            commands.create_repository(
                request.user.actor, project_id, data.get("name", ""), data.get("private", True)
            )
        return Response({"data": _repos().views.page(request.user.actor, project_id)}, status=201)


class JoinRepositoryView(APIView):
    """A team member asks for (or re-sends) their GitHub invitation."""

    def post(self, request: Request, project_id: int) -> Response:
        result = _repos().commands.join_repository(request.user.actor, project_id)
        page = _repos().views.page(request.user.actor, project_id)
        return Response({"data": {"result": result, "page": page}})


class InstallUrlView(APIView):
    """The client's link to GitHub's install screen, carrying a signed state."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": {"url": _repos().commands.install_url(request.user.actor, project_id)}})


class InstallationSerializer(serializers.Serializer):
    installation_id = serializers.IntegerField(min_value=1)
    state = serializers.CharField(max_length=500)


class InstallationsView(APIView):
    """GitHub's Setup URL hands the client back to NextNode; the page posts here."""

    def post(self, request: Request) -> Response:
        body = InstallationSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        project_id = _repos().commands.complete_install(
            request.user.actor, body.validated_data["installation_id"], body.validated_data["state"]
        )
        return Response({"data": {"project_id": project_id}}, status=201)


class NdaView(APIView):
    def post(self, request: Request, project_id: int) -> Response:
        _repos().commands.accept_nda(request.user.actor, project_id)
        return Response({"data": _repos().views.page(request.user.actor, project_id)})


class RepoAdminSerializer(serializers.Serializer):
    account_id = serializers.IntegerField(min_value=1)
    confirm = serializers.CharField(max_length=200, allow_blank=True)


class RepoAdminView(APIView):
    def put(self, request: Request, project_id: int) -> Response:
        body = RepoAdminSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        _repos().commands.set_repo_admin(
            request.user.actor, project_id, body.validated_data["account_id"], body.validated_data["confirm"]
        )
        return Response({"data": _repos().views.page(request.user.actor, project_id)})


class SyncView(APIView):
    def post(self, request: Request, project_id: int) -> Response:
        return Response({"data": {"changes": _repos().commands.sync_now(request.user.actor, project_id)}})


class AuditLogView(APIView):
    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": _repos().views.audit_log(request.user.actor, project_id)})


class TransferSerializer(serializers.Serializer):
    new_owner = serializers.CharField(max_length=100)
    confirm = serializers.CharField(max_length=200, allow_blank=True)


class TransferView(APIView):
    def post(self, request: Request, project_id: int) -> Response:
        body = TransferSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        _repos().commands.start_transfer(
            request.user.actor, project_id, body.validated_data["new_owner"], body.validated_data["confirm"]
        )
        return Response({"data": _repos().views.page(request.user.actor, project_id)})


class GitHubWebhookView(APIView):
    """GitHub's signature is the authentication: no Clerk token. The raw body is verified."""

    authentication_classes = ()
    permission_classes = (AllowAny,)

    def post(self, request: Request) -> Response:
        result = _repos().webhook.execute(
            request.body,
            request.headers.get("X-Hub-Signature-256"),
            request.headers.get("X-GitHub-Delivery", ""),
            request.headers.get("X-GitHub-Event", ""),
        )
        return Response({"data": {"result": result}})
