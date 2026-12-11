"""Deactivate, activate and delete your own account (NN-48, #191).

- ``GET    /api/me/account/``             what deactivating or deleting would do
- ``POST   /api/me/account/deactivate/``  sign-out follows in the browser
- ``POST   /api/me/account/activate/``    the only call a deactivated account may make, besides /api/me/
- ``DELETE /api/me/account/``             deletes the account and its Clerk user (200)
"""

from dataclasses import asdict

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container
from nextnode.presentation.api.permissions import SignedIn


class AccountLifecycleView(APIView):
    def get(self, request: Request) -> Response:
        view = get_container().account_lifecycle.preview(request.user.actor)
        return Response({"data": asdict(view)})

    def delete(self, request: Request) -> Response:
        get_container().account_lifecycle.delete(request.user.actor)
        return Response({"data": {"status": "deleted"}})


class DeactivateAccountView(APIView):
    def post(self, request: Request) -> Response:
        view = get_container().account_lifecycle.deactivate(request.user.actor)
        return Response({"data": asdict(view)})


class ActivateAccountView(APIView):
    permission_classes = (SignedIn,)

    def post(self, request: Request) -> Response:
        view = get_container().account_lifecycle.activate(request.user.actor)
        return Response({"data": asdict(view)})


class AvatarSyncView(APIView):
    """POST after uploading or removing a picture with Clerk: NextNode copies its address."""

    def post(self, request: Request) -> Response:
        view = get_container().sync_avatar.execute(request.user.actor)
        return Response({"data": asdict(view)})
