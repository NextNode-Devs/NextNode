"""Lead and member replacement on client projects over REST (A10, #184)."""

from dataclasses import asdict

from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container


class TeamChangesView(APIView):
    """The Team tab: seats, candidates, the Lead's activity, a proposal and the viewer's actions."""

    def get(self, request: Request, project_id: int) -> Response:
        changes = get_container().replacement_views.team_changes(request.user.actor, project_id)
        return Response({"data": asdict(changes)})


class LeaveTeamView(APIView):
    def post(self, request: Request, project_id: int) -> Response:
        get_container().replacement.leave(request.user.actor, project_id)
        return Response({"data": {"left": True}})


class RemoveMemberView(APIView):
    def post(self, request: Request, project_id: int, account_id: int) -> Response:
        get_container().replacement.remove(request.user.actor, project_id, account_id)
        return Response({"data": {"removed": True}})


class ProposalSerializer(serializers.Serializer):
    candidate_account_id = serializers.IntegerField(min_value=1)


class LeadProposalsView(APIView):
    def post(self, request: Request, project_id: int) -> Response:
        body = ProposalSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        proposal = get_container().replacement.propose_lead(
            request.user.actor, project_id, body.validated_data["candidate_account_id"]
        )
        return Response({"data": {"id": proposal.id, "status": proposal.status}}, status=201)


class DecideProposalView(APIView):
    approve = True

    def post(self, request: Request, proposal_id: int) -> Response:
        decided = get_container().replacement.decide(request.user.actor, proposal_id, self.approve)
        return Response({"data": {"id": decided.id, "status": decided.status}})


class DeclineProposalView(DecideProposalView):
    approve = False


class SignOfferView(APIView):
    """GET: the new Lead's signing screen (the new Lead and the client). POST: the new Lead signs."""

    def get(self, request: Request, project_id: int) -> Response:
        return Response({"data": get_container().replacement_views.resign(request.user.actor, project_id)})

    def post(self, request: Request, project_id: int) -> Response:
        get_container().replacement.sign_offer(request.user.actor, project_id)
        return Response({"data": get_container().replacement_views.resign(request.user.actor, project_id)})
