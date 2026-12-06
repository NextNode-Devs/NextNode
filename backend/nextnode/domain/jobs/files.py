"""A job's code files (NN-52): one ZIP archive per job, checked by its
extension **and** its bytes, so a renamed file is refused. Stored under a
generated key through ``FileStorage``, like requirement documents; the size
limit is the same setting. The archive is never unpacked on the server."""

from __future__ import annotations

import io
import zipfile
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from nextnode.domain.errors import ValidationError

FILE_FIELD = "file"
NOTE_FIELD = "note"
NOTE_MAX = 1000
CONTENT_TYPE = "application/zip"


def _refuse(message: str) -> ValidationError:
    return ValidationError(message, {FILE_FIELD: [message]})


def check_code_archive(filename: str, content: bytes) -> None:
    """Raises on the ``file`` field unless this is a real, non-empty ZIP."""
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension != "zip":
        raise _refuse("Upload your code as one .zip file.")
    if not content:
        raise _refuse("This file is empty.")
    if not content.startswith(b"PK\x03\x04"):
        raise _refuse("This file isn't a real ZIP file. Upload your code as one .zip file.")
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            files = [name for name in archive.namelist() if not name.endswith("/")]
    except (zipfile.BadZipFile, ValueError):
        raise _refuse("This ZIP file is damaged. Make it again and upload it.") from None
    if not files:
        raise _refuse("This ZIP file has no files in it.")


def clean_note(note: str) -> str:
    text = note.strip()
    if len(text) > NOTE_MAX:
        message = f"Use at most {NOTE_MAX} characters."
        raise ValidationError("The note is too long.", {NOTE_FIELD: [message]})
    return text


@dataclass(frozen=True)
class JobSubmission:
    """The developer's code for one job. One per job: ``Submitted`` is final
    until the client approves."""

    id: UUID
    job_id: int
    developer_account_id: int
    storage_key: str  # generated; never derived from the uploaded name
    filename: str  # display only
    size_bytes: int
    note: str
    submitted_at: datetime | None = None
