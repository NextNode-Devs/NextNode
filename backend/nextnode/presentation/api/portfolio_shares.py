"""Portfolio share links over REST (Q4). Every rule (whose link, one live link,
what the public sees) is in the use case, so a request that skips the UI gets
the same answer.

``GET /api/share/portfolios/{token}/`` is the only endpoint that serves data
without a sign-in. It is rate-limited per client address, and wrong guesses
count against the limit too."""

from dataclasses import asdict

from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from nextnode.infrastructure.container import get_container

PUBLIC_RATE = "60/min"


class PublicShareThrottle(SimpleRateThrottle):
    """Per client address. The rate is set here rather than in settings so
    tests can lower it with ``monkeypatch``."""

    scope = "share_portfolio"
    rate = PUBLIC_RATE

    def get_cache_key(self, request: Request, view: APIView) -> str:
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class MyPortfolioShareView(APIView):
    """The signed-in developer's own link. GET: the live link, if any.
    POST: a new link (the old one stops). DELETE: turn the link off."""

    def get(self, request: Request) -> Response:
        view = get_container().portfolio_sharing.status(request.user.actor)
        return Response({"data": asdict(view)})

    def post(self, request: Request) -> Response:
        view = get_container().portfolio_sharing.create(request.user.actor)
        return Response({"data": asdict(view)}, status=201)

    def delete(self, request: Request) -> Response:
        view = get_container().portfolio_sharing.revoke(request.user.actor)
        return Response({"data": asdict(view)})


class SharedPortfolioView(APIView):
    """The public, read-only portfolio for whoever holds a live link."""

    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (PublicShareThrottle,)

    def get(self, request: Request, token: str) -> Response:
        view = get_container().portfolio_sharing.public(token)
        response = Response({"data": asdict(view)})
        response["Cache-Control"] = "no-store"
        response["X-Robots-Tag"] = "noindex, nofollow"
        return response
