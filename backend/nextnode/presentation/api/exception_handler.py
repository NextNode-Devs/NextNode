"""The single place errors become HTTP responses.

Shape: ``{"error": {"code", "message", "fields"?, "details"?}}``; ``details``
carries a lost-access ``reason`` and ``at`` (A0). Unknown exceptions are
logged server-side and answered with a generic 500 that reveals nothing.
"""

import logging

from django.http import Http404
from rest_framework import exceptions as drf
from rest_framework.response import Response

from nextnode.application.accounts.lifecycle_ports import IdentityUnavailableError
from nextnode.application.payments.ports import InvalidWebhookError, PaymentsUnavailableError
from nextnode.application.repos.ports import (
    GitHubRefusedError,
    GitHubUnavailableError,
    InvalidGitHubWebhookError,
)
from nextnode.domain import errors as domain
from nextnode.domain.payments import PaymentMismatchError

logger = logging.getLogger(__name__)

DOMAIN_STATUS = {
    domain.ValidationError: 400,
    domain.ForbiddenError: 403,
    domain.NotFoundError: 404,
    domain.ConflictError: 409,
    domain.InvalidStateTransitionError: 409,
    PaymentMismatchError: 400,
    IdentityUnavailableError: 503,  # NN-48: Clerk couldn't delete the sign-in
}


def error_body(code: str, message: str, fields: dict | None = None, details: dict | None = None) -> dict:
    error: dict = {"code": code, "message": message}
    if fields:
        error["fields"] = fields
    if details:
        error["details"] = details
    return {"error": error}


def _flatten(detail, prefix: str = "") -> dict[str, list[str]]:
    """DRF error detail → ``{"field": [messages]}``. Nested serializers and
    list items use dotted names (``developer.headline``, ``projects.0.title``),
    the same names the domain puts on its own errors."""
    if isinstance(detail, dict):
        fields: dict[str, list[str]] = {}
        for key, value in detail.items():
            fields.update(_flatten(value, f"{prefix}{key}."))
        return fields
    if isinstance(detail, list) and any(isinstance(item, dict) for item in detail):
        fields = {}
        for index, item in enumerate(detail):
            if item:
                fields.update(_flatten(item, f"{prefix}{index}."))
        return fields
    name = prefix.removesuffix(".") or "non_field_errors"
    return {name: [str(item) for item in (detail if isinstance(detail, list) else [detail])]}


def handle_exception(exc: Exception, context: dict) -> Response:
    if isinstance(exc, domain.DomainError):
        # Nearest mapped ancestor: AlreadyOnboardedError → ConflictError → 409.
        status = next((DOMAIN_STATUS[cls] for cls in type(exc).__mro__ if cls in DOMAIN_STATUS), 400)
        fields = exc.fields if isinstance(exc, domain.ValidationError) else None
        details = exc.details if isinstance(exc, domain.ForbiddenError) else None
        return Response(error_body(exc.code, exc.message, fields, details), status=status)

    if isinstance(exc, InvalidWebhookError):
        return Response(error_body("INVALID_WEBHOOK", str(exc)), status=400)

    if isinstance(exc, PaymentsUnavailableError):
        return Response(error_body("PAYMENTS_UNAVAILABLE", str(exc)), status=503)

    if isinstance(exc, InvalidGitHubWebhookError):  # #199
        return Response(error_body("INVALID_WEBHOOK", str(exc)), status=400)

    if isinstance(exc, GitHubRefusedError):
        return Response(error_body("GITHUB_REFUSED", str(exc)), status=409)

    if isinstance(exc, GitHubUnavailableError):
        return Response(error_body("GITHUB_UNAVAILABLE", str(exc)), status=503)

    if isinstance(exc, Http404):
        exc = drf.NotFound()

    if isinstance(exc, drf.ValidationError):
        return Response(
            error_body("VALIDATION_ERROR", "Some fields need attention.", _flatten(exc.detail)), status=400
        )

    if isinstance(exc, drf.APIException):
        codes = {
            drf.NotAuthenticated: "UNAUTHENTICATED",
            drf.AuthenticationFailed: "UNAUTHENTICATED",
            drf.PermissionDenied: "FORBIDDEN",
            drf.NotFound: "NOT_FOUND",
            drf.MethodNotAllowed: "METHOD_NOT_ALLOWED",
            drf.UnsupportedMediaType: "UNSUPPORTED_MEDIA_TYPE",
            drf.ParseError: "PARSE_ERROR",
            drf.Throttled: "RATE_LIMITED",
        }
        code = next((value for cls, value in codes.items() if isinstance(exc, cls)), "ERROR")
        response = Response(error_body(code, str(exc.detail)), status=exc.status_code)
        if getattr(exc, "auth_header", None):
            response["WWW-Authenticate"] = exc.auth_header
        return response

    logger.exception("Unhandled error in %s", context.get("view").__class__.__name__)
    return Response(error_body("INTERNAL_ERROR", "Something went wrong on our side."), status=500)
