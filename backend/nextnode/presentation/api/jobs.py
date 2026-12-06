"""Jobs over REST (NN-52, #195). Request in, one use case call, response out.
Every rule (who, which dates, which state, the ZIP checks) is in the use case
or the entity, so a request that skips the UI gets the same answer."""

from dataclasses import asdict

from django.http import HttpResponse
from django.utils.http import content_disposition_header
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from nextnode.application.jobs.dto import JobCommand
from nextnode.application.projects.documents import Upload
from nextnode.infrastructure.container import get_container
from nextnode.presentation.api.account_serializers import StrictSerializer

_LIST_BOUND = 50  # the real limit (20 skills) comes from the domain


def _text() -> serializers.CharField:
    return serializers.CharField(allow_blank=True, trim_whitespace=False)


class JobSerializer(StrictSerializer):
    """Shape and types only; lengths, skills and the date rules live in the domain."""

    title = _text()
    description = _text()
    skills = serializers.ListField(child=_text(), max_length=_LIST_BOUND)
    start_date = serializers.DateField()
    due_date = serializers.DateField()

    def to_command(self) -> JobCommand:
        data = self.validated_data
        return JobCommand(
            title=data["title"],
            description=data["description"],
            skills=data["skills"],
            start_date=data["start_date"],
            due_date=data["due_date"],
        )


class JobsView(APIView):
    """GET: a client's own jobs (expired ones included), or a developer's open feed.
    POST: a client posts a job."""

    def get(self, request: Request) -> Response:
        views = get_container().jobs.browse(request.user.actor)
        return Response({"data": [asdict(v) for v in views]})

    def post(self, request: Request) -> Response:
        body = JobSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        view = get_container().jobs.post(request.user.actor, body.to_command())
        return Response({"data": asdict(view)}, status=201)


class TakenJobsView(APIView):
    """The jobs the signed-in developer took."""

    def get(self, request: Request) -> Response:
        views = get_container().jobs.taken(request.user.actor)
        return Response({"data": [asdict(v) for v in views]})


class JobDetailView(APIView):
    def get(self, request: Request, job_id: int) -> Response:
        view = get_container().jobs.get(request.user.actor, job_id)
        return Response({"data": asdict(view)})


class TakeJobView(APIView):
    def post(self, request: Request, job_id: int) -> Response:
        view = get_container().jobs.take(request.user.actor, job_id)
        return Response({"data": asdict(view)})


class JobSubmissionView(APIView):
    """The developer submits their code: multipart field ``file`` (one ZIP) and an optional ``note``."""

    parser_classes = (MultiPartParser,)

    def post(self, request: Request, job_id: int) -> Response:
        file = request.FILES.get("file")
        upload = Upload(file.name or "", file.size or 0, file.read) if file is not None else None
        note = request.data.get("note") or ""
        view = get_container().jobs.submit(request.user.actor, job_id, upload, str(note))
        return Response({"data": asdict(view)}, status=201)


class JobSubmissionFileView(APIView):
    """The ZIP, for the job's client and its developer only (bearer token, like the rest of the API)."""

    def get(self, request: Request, job_id: int) -> HttpResponse:
        file = get_container().jobs.download(request.user.actor, job_id)
        response = HttpResponse(file.content, content_type=file.content_type)
        response["Content-Disposition"] = content_disposition_header(True, file.filename)
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"
        return response


class ApproveJobView(APIView):
    def post(self, request: Request, job_id: int) -> Response:
        view = get_container().jobs.approve(request.user.actor, job_id)
        return Response({"data": asdict(view)})
