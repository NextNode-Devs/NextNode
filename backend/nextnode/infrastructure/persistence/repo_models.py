"""Project repositories through the NextNode GitHub App (#199). Registered
through ``phase3_models.py``. NextNode stores the link, who has access, the
NDA acceptances, what GitHub reported and an audit log; never the code."""

from django.db import models
from django.db.models import Q

from nextnode.infrastructure.persistence.models import AccountModel, ProjectModel


class GitHubInstallationModel(models.Model):
    installation_id = models.BigIntegerField(unique=True)
    account_login = models.CharField(max_length=100)
    account_type = models.CharField(max_length=16)  # Organization | User
    client = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="github_installations")
    installed_at = models.DateTimeField()
    removed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "github_installation"

    def __str__(self) -> str:
        return f"{self.account_login} ({self.installation_id})"


class ProjectInstallationModel(models.Model):
    """Which installation a project uses (a client's one installation can serve many projects)."""

    project = models.OneToOneField(ProjectModel, on_delete=models.CASCADE, related_name="github_installation")
    installation = models.ForeignKey(
        GitHubInstallationModel, on_delete=models.CASCADE, related_name="projects"
    )

    class Meta:
        db_table = "github_project_installation"

    def __str__(self) -> str:
        return f"project {self.project_id} via {self.installation_id}"


class LinkedRepositoryModel(models.Model):
    project = models.OneToOneField(ProjectModel, on_delete=models.CASCADE, related_name="repository")
    installation = models.ForeignKey(
        GitHubInstallationModel, on_delete=models.PROTECT, related_name="repositories"
    )
    full_name = models.CharField(max_length=200, unique=True)
    html_url = models.URLField(max_length=300)
    default_branch = models.CharField(max_length=100, default="main")
    repo_admin = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    created_by_nextnode = models.BooleanField()
    linked_at = models.DateTimeField()
    disconnected_at = models.DateTimeField(null=True, blank=True)
    transfer_to = models.CharField(max_length=100, blank=True)

    class Meta:
        db_table = "github_repository"

    def __str__(self) -> str:
        return self.full_name


class RepoAccessModel(models.Model):
    """What NextNode last gave each GitHub user on a project's repository."""

    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="repo_access")
    github_login = models.CharField(max_length=100)
    role = models.CharField(max_length=10)  # pull | push | maintain
    # invited: GitHub emailed them; joined: GitHub confirmed; requested: GitHub refused, admin asked
    state = models.CharField(max_length=10, default="invited")
    first_pull_request_url = models.URLField(max_length=500, blank=True)  # getting-started checklist
    updated_at = models.DateTimeField()

    class Meta:
        db_table = "github_repo_access"
        constraints = (
            models.UniqueConstraint(fields=["project", "github_login"], name="repo_access_once"),
            models.CheckConstraint(
                condition=Q(role__in=["pull", "push", "maintain"]), name="repo_access_role_valid"
            ),
            models.CheckConstraint(
                condition=Q(state__in=["invited", "joined", "requested"]), name="repo_access_state_valid"
            ),
        )

    def __str__(self) -> str:
        return f"{self.github_login}: {self.role}"


class NdaAcceptanceModel(models.Model):
    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="nda_acceptances")
    account = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="nda_acceptances")
    version = models.CharField(max_length=20)
    accepted_at = models.DateTimeField()

    class Meta:
        db_table = "repo_nda_acceptance"
        constraints = (
            models.UniqueConstraint(fields=["project", "account", "version"], name="nda_accepted_once"),
        )

    def __str__(self) -> str:
        return f"NDA {self.version} by {self.account_id}"


class JobGrantModel(models.Model):
    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="repo_job_grants")
    account = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+")
    job_ref = models.CharField(max_length=64)
    branch = models.CharField(max_length=200)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "github_job_grant"

    def __str__(self) -> str:
        return f"job {self.job_ref} access for {self.account_id}"


class RepoEventModel(models.Model):
    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="repo_events")
    kind = models.CharField(max_length=32)
    title = models.CharField(max_length=200)
    url = models.URLField(max_length=500, blank=True)
    status = models.CharField(max_length=10)
    at = models.DateTimeField()

    class Meta:
        db_table = "github_repo_event"
        ordering = ("-at", "-id")

    def __str__(self) -> str:
        return self.title


class RepoAuditModel(models.Model):
    project = models.ForeignKey(ProjectModel, on_delete=models.CASCADE, related_name="repo_audit")
    actor = models.ForeignKey(AccountModel, on_delete=models.PROTECT, related_name="+", null=True)
    action = models.CharField(max_length=40)
    detail = models.CharField(max_length=500)
    at = models.DateTimeField()

    class Meta:
        db_table = "github_repo_audit"
        ordering = ("-at", "-id")

    def __str__(self) -> str:
        return f"{self.action}: {self.detail}"


class GitHubDeliveryModel(models.Model):
    """Every processed webhook delivery id, so a redelivery changes nothing."""

    delivery_id = models.CharField(max_length=64, primary_key=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "github_delivery"

    def __str__(self) -> str:
        return self.delivery_id
