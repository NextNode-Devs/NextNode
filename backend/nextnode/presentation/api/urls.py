from django.urls import path

from nextnode.presentation.api import (
    certificates,
    closing,
    dashboard,
    feature_changes,
    interest,
    invite_links,
    jobs,
    matching,
    milestones,
    notifications,
    payment_lifecycle,
    portfolio_shares,
    ratings,
    replacement,
    repos,
    stars,
    start_gate,
    stewardship,
    teams,
    workspace,
)
from nextnode.presentation.api.account_lifecycle import (
    AccountLifecycleView,
    ActivateAccountView,
    AvatarSyncView,
    DeactivateAccountView,
)
from nextnode.presentation.api.accounts import AccountView, MeView, OnboardingView, SkillsView
from nextnode.presentation.api.conversations import (
    ConversationDetailView,
    ConversationListView,
    ConversationMessagesView,
    ConversationReadView,
)
from nextnode.presentation.api.hiring import (
    AcceptInvitationView,
    DeclineInvitationView,
    HireView,
    LeadApplicationsView,
    LeadCandidacyView,
    LeadInvitationsView,
    MyLeadCandidaciesView,
    ProjectLeadChatsView,
    WithdrawApplicationView,
)
from nextnode.presentation.api.payments import DepositCheckoutView, StripeWebhookView
from nextnode.presentation.api.portfolios import (
    DeveloperDirectoryView,
    DeveloperPortfolioView,
    MyPortfolioView,
)
from nextnode.presentation.api.projects import (
    DocumentLinkView,
    FileDownloadView,
    MyProjectsView,
    ProjectDetailView,
    ProjectDocumentsView,
    ProjectIdeasView,
    ProjectsView,
)
from nextnode.presentation.api.views import HealthView

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("me/", MeView.as_view(), name="me"),
    path("me/account/", AccountLifecycleView.as_view(), name="me-account"),  # NN-48
    path("me/account/deactivate/", DeactivateAccountView.as_view(), name="me-account-deactivate"),
    path("me/account/activate/", ActivateAccountView.as_view(), name="me-account-activate"),
    path("me/avatar/", AvatarSyncView.as_view(), name="me-avatar"),
    path("accounts/<int:account_id>/", AccountView.as_view(), name="account"),
    path("onboarding/", OnboardingView.as_view(), name="onboarding"),
    path("skills/", SkillsView.as_view(), name="skills"),
    # Portfolios (#2). "me/" comes first so it isn't read as an id.
    path("developers/", DeveloperDirectoryView.as_view(), name="developers"),
    path("developers/me/portfolio/", MyPortfolioView.as_view(), name="my-portfolio"),
    path(  # Q4: the developer's own share link
        "developers/me/portfolio/share/",
        portfolio_shares.MyPortfolioShareView.as_view(),
        name="my-portfolio-share",
    ),
    path("developers/me/certificates/", certificates.MyCertificatesView.as_view(), name="my-certificates"),
    path(
        "developers/me/certificates/<uuid:certificate_id>/",
        certificates.MyCertificateView.as_view(),
        name="my-certificate",
    ),
    path(
        "developers/<int:account_id>/certificates/",
        certificates.DeveloperCertificatesView.as_view(),
        name="developer-certificates",
    ),
    path(
        "developers/<int:account_id>/certificates/<uuid:certificate_id>/file/",
        certificates.CertificateFileView.as_view(),
        name="certificate-file",
    ),
    path("developers/<int:account_id>/", DeveloperPortfolioView.as_view(), name="developer"),
    path("conversations/", ConversationListView.as_view(), name="conversations"),
    path("conversations/<uuid:conversation_id>/", ConversationDetailView.as_view(), name="conversation"),
    path(
        "conversations/<uuid:conversation_id>/messages/",
        ConversationMessagesView.as_view(),
        name="conversation-messages",
    ),
    path(
        "conversations/<uuid:conversation_id>/read/",
        ConversationReadView.as_view(),
        name="conversation-read",
    ),
    # Projects and requirement documents (#3). "mine/" comes first so it isn't read as an id.
    path("projects/", ProjectsView.as_view(), name="projects"),
    path("projects/mine/", MyProjectsView.as_view(), name="my-projects"),
    path("project-ideas/", ProjectIdeasView.as_view(), name="project-ideas"),
    path("projects/<int:project_id>/", ProjectDetailView.as_view(), name="project"),
    path("projects/<int:project_id>/documents/", ProjectDocumentsView.as_view(), name="project-documents"),
    path(
        "projects/<int:project_id>/documents/<uuid:document_id>/link/",
        DocumentLinkView.as_view(),
        name="project-document-link",
    ),
    path("files/<str:token>/", FileDownloadView.as_view(), name="file-download"),
    # Hire Lead (#4)
    path("projects/<int:project_id>/lead-applications/", LeadApplicationsView.as_view(), name="lead-apply"),
    path("projects/<int:project_id>/lead-invitations/", LeadInvitationsView.as_view(), name="lead-invite"),
    path("projects/<int:project_id>/lead-chats/", ProjectLeadChatsView.as_view(), name="lead-chats"),
    path("lead-candidacies/mine/", MyLeadCandidaciesView.as_view(), name="my-lead-candidacies"),
    path("lead-candidacies/<uuid:candidacy_id>/", LeadCandidacyView.as_view(), name="lead-candidacy"),
    path("lead-candidacies/<uuid:candidacy_id>/hire/", HireView.as_view(), name="lead-hire"),
    path("lead-invitations/<uuid:candidacy_id>/accept/", AcceptInvitationView.as_view(), name="lead-accept"),
    path(
        "lead-invitations/<uuid:candidacy_id>/decline/", DeclineInvitationView.as_view(), name="lead-decline"
    ),
    path(
        "lead-applications/<uuid:candidacy_id>/withdraw/",
        WithdrawApplicationView.as_view(),
        name="lead-withdraw",
    ),
    # Hire Devs (#5)
    path("projects/<int:project_id>/team/", teams.TeamView.as_view(), name="team"),
    path("projects/<int:project_id>/team/size/", teams.TeamSizeView.as_view(), name="team-size"),
    path("team-candidacies/mine/", teams.MyTeamCandidaciesView.as_view(), name="my-team-candidacies"),
    path("team-candidacies/<uuid:candidacy_id>/", teams.TeamCandidacyView.as_view(), name="team-candidacy"),
    path(
        "projects/<int:project_id>/team/applications/",
        teams.TeamApplicationsView.as_view(),
        name="team-apply",
    ),
    path(
        "projects/<int:project_id>/team/invitations/", teams.TeamInvitationsView.as_view(), name="team-invite"
    ),
    path("projects/<int:project_id>/team/spots/", teams.SpotsView.as_view(), name="team-spots"),  # A9
    # Lead and member replacement (A10, #184)
    path(
        "projects/<int:project_id>/team/changes/", replacement.TeamChangesView.as_view(), name="team-changes"
    ),
    path("projects/<int:project_id>/team/leave/", replacement.LeaveTeamView.as_view(), name="team-leave"),
    path(
        "projects/<int:project_id>/team/members/<int:account_id>/remove/",
        replacement.RemoveMemberView.as_view(),
        name="team-remove-member",
    ),
    path(
        "projects/<int:project_id>/team/lead-proposals/",
        replacement.LeadProposalsView.as_view(),
        name="lead-proposals",
    ),
    path(
        "lead-proposals/<int:proposal_id>/approve/",
        replacement.DecideProposalView.as_view(),
        name="lead-proposal-approve",
    ),
    path(
        "lead-proposals/<int:proposal_id>/decline/",
        replacement.DeclineProposalView.as_view(),
        name="lead-proposal-decline",
    ),
    path(
        "projects/<int:project_id>/team/sign-offer/",
        replacement.SignOfferView.as_view(),
        name="team-sign-offer",
    ),
    path(
        "team-invitations/<uuid:candidacy_id>/accept/",
        teams.AcceptInvitationView.as_view(),
        name="team-invitation-accept",
    ),
    path(
        "team-invitations/<uuid:candidacy_id>/decline/",
        teams.DeclineInvitationView.as_view(),
        name="team-invitation-decline",
    ),
    path(
        "team-applications/<uuid:candidacy_id>/accept/",
        teams.AcceptApplicationView.as_view(),
        name="team-application-accept",
    ),
    path(
        "team-applications/<uuid:candidacy_id>/reject/",
        teams.RejectApplicationView.as_view(),
        name="team-application-reject",
    ),
    path(
        "team-applications/<uuid:candidacy_id>/withdraw/",
        teams.WithdrawApplicationView.as_view(),
        name="team-application-withdraw",
    ),
    # Project start gate (#6)
    path("projects/<int:project_id>/start/", start_gate.StartGateView.as_view(), name="start-gate"),
    path(
        "projects/<int:project_id>/close-proposal/",
        start_gate.CloseProposalView.as_view(),
        name="close-proposal",
    ),
    path("projects/<int:project_id>/offers/", start_gate.OffersView.as_view(), name="offers"),
    path(
        "projects/<int:project_id>/offers/deposit-preview/",
        start_gate.DepositPreviewView.as_view(),
        name="offer-deposit-preview",
    ),
    path("projects/<int:project_id>/milestones/", start_gate.MilestonesView.as_view(), name="milestones"),
    # Interest requests and project handover (NN-43, #186)
    path(
        "projects/<int:project_id>/interest/", interest.ProjectInterestView.as_view(), name="project-interest"
    ),
    path("interest/<int:interest_id>/", interest.InterestDetailView.as_view(), name="interest"),
    path("interest/<int:interest_id>/accept/", interest.AcceptInterestView.as_view(), name="interest-accept"),
    path(
        "interest/<int:interest_id>/decline/", interest.DeclineInterestView.as_view(), name="interest-decline"
    ),
    path(
        "interest/<int:interest_id>/request-lead/",
        interest.RequestLeadView.as_view(),
        name="interest-request-lead",
    ),
    path("projects/<int:project_id>/handover/", interest.HandOverView.as_view(), name="project-handover"),
    path(
        "handovers/<int:handover_id>/accept/", interest.AcceptHandoverView.as_view(), name="handover-accept"
    ),
    path(
        "handovers/<int:handover_id>/decline/",
        interest.DeclineHandoverView.as_view(),
        name="handover-decline",
    ),
    path(
        "handovers/<int:handover_id>/withdraw/",
        interest.WithdrawHandoverView.as_view(),
        name="handover-withdraw",
    ),
    # Ratings and Team Lead references (A8, #182)
    path("projects/<int:project_id>/ratings/", ratings.ProjectRatingsView.as_view(), name="project-ratings"),
    path(
        "developers/<int:account_id>/ratings/",
        ratings.DeveloperRatingsView.as_view(),
        name="developer-ratings",
    ),
    path(
        "developers/<int:account_id>/references/",
        ratings.DeveloperReferencesView.as_view(),
        name="developer-references",
    ),
    # Workspace extras (NN-53, #194)
    path("projects/<int:project_id>/meetings/", workspace.MeetingsView.as_view(), name="project-meetings"),
    path(
        "projects/<int:project_id>/meetings/<int:link_id>/",
        workspace.MeetingView.as_view(),
        name="project-meeting",
    ),
    path("projects/<int:project_id>/updates/", workspace.UpdatesView.as_view(), name="project-updates"),
    path(
        "projects/<int:project_id>/confidential/",
        workspace.ConfidentialView.as_view(),
        name="project-confidential",
    ),
    # Client stars (NN-44, #187)
    path("projects/<int:project_id>/star/", stars.ProjectStarView.as_view(), name="project-star"),
    # Feature changes after signing (NN-46, #189)
    path(
        "projects/<int:project_id>/feature-changes/",
        feature_changes.FeatureChangesView.as_view(),
        name="feature-changes",
    ),
    path(
        "feature-changes/<int:change_id>/open/",
        feature_changes.OpenFeatureChangeView.as_view(),
        name="feature-change-open",
    ),
    path(
        "feature-changes/<int:change_id>/accept/",
        feature_changes.AcceptFeatureChangeView.as_view(),
        name="feature-change-accept",
    ),
    path(
        "feature-changes/<int:change_id>/decline/",
        feature_changes.DeclineFeatureChangeView.as_view(),
        name="feature-change-decline",
    ),
    # Finishing a client project (A7, #181)
    path("projects/<int:project_id>/closing/", closing.ClosingView.as_view(), name="project-closing"),
    path(
        "projects/<int:project_id>/final-approval/",
        closing.FinalApprovalView.as_view(),
        name="project-final-approval",
    ),
    path(
        "developers/<int:account_id>/shipped-projects/",
        closing.ShippedProjectsView.as_view(),
        name="developer-shipped-projects",
    ),
    # The unified dashboard (A5, #179)
    path("dashboard/", dashboard.DashboardView.as_view(), name="dashboard"),
    # Developer matches for Hire Devs (A6, #180)
    path(
        "projects/<int:project_id>/developer-matches/",
        matching.DeveloperMatchesView.as_view(),
        name="developer-matches",
    ),
    # Team invitation links (A4, #178)
    path(
        "projects/<int:project_id>/invite-links/",
        invite_links.ProjectInviteLinksView.as_view(),
        name="project-invite-links",
    ),
    path(
        "projects/<int:project_id>/invite-links/revoke/",
        invite_links.RevokeInviteLinksView.as_view(),
        name="project-invite-links-revoke",
    ),
    path("invite-links/<str:token>/", invite_links.InviteLinkView.as_view(), name="invite-link"),
    path(
        "invite-links/<str:token>/accept/",
        invite_links.AcceptInviteLinkView.as_view(),
        name="invite-link-accept",
    ),
    # Shared portfolios (Q4): the only public data endpoint, rate-limited
    path(
        "share/portfolios/<str:token>/",
        portfolio_shares.SharedPortfolioView.as_view(),
        name="shared-portfolio",
    ),
    # Notifications (A3, #177)
    path("notifications/", notifications.NotificationsView.as_view(), name="notifications"),
    path("notifications/read-all/", notifications.MarkAllReadView.as_view(), name="notifications-read-all"),
    path(
        "notifications/settings/",
        notifications.NotificationSettingsView.as_view(),
        name="notification-settings",
    ),
    path(
        "notifications/<int:notification_id>/read/",
        notifications.MarkReadView.as_view(),
        name="notification-read",
    ),
    # Milestone delivery and review (A2, #176)
    path(
        "projects/<int:project_id>/milestones/reviews/",
        milestones.MilestoneBoardView.as_view(),
        name="milestone-board",
    ),
    path(
        "milestones/<int:milestone_id>/submit/",
        milestones.SubmitMilestoneView.as_view(),
        name="milestone-submit",
    ),
    path(
        "milestones/<int:milestone_id>/approve/",
        milestones.ApproveMilestoneView.as_view(),
        name="milestone-approve",
    ),
    path(
        "milestones/<int:milestone_id>/request-revision/",
        milestones.RequestRevisionView.as_view(),
        name="milestone-request-revision",
    ),
    path("offers/<int:offer_id>/accept/", start_gate.AcceptOfferView.as_view(), name="offer-accept"),
    path("offers/<int:offer_id>/decline/", start_gate.DeclineOfferView.as_view(), name="offer-decline"),
    path("projects/<int:project_id>/timeline/", start_gate.TimelineView.as_view(), name="timeline"),
    path(
        "projects/<int:project_id>/deposit/checkout/",
        DepositCheckoutView.as_view(),
        name="deposit-checkout",
    ),
    path("payments/stripe/webhook/", StripeWebhookView.as_view(), name="stripe-webhook"),
    # Project repositories through the NextNode GitHub App (#199)
    path("github/webhook/", repos.GitHubWebhookView.as_view(), name="github-webhook"),
    # smee-client and hand-typed settings drop the slash, and a POST can't be redirected.
    path("github/webhook", repos.GitHubWebhookView.as_view(), name="github-webhook-no-slash"),
    path("github/installations/", repos.InstallationsView.as_view(), name="github-installations"),
    path("projects/<int:project_id>/repository/", repos.RepositoryView.as_view(), name="repository"),
    path(
        "projects/<int:project_id>/repository/install-url/",
        repos.InstallUrlView.as_view(),
        name="repo-install-url",
    ),
    path("projects/<int:project_id>/repository/nda/", repos.NdaView.as_view(), name="repo-nda"),
    path("projects/<int:project_id>/repository/join/", repos.JoinRepositoryView.as_view(), name="repo-join"),
    path("projects/<int:project_id>/repository/admin/", repos.RepoAdminView.as_view(), name="repo-admin"),
    path("projects/<int:project_id>/repository/sync/", repos.SyncView.as_view(), name="repo-sync"),
    path("projects/<int:project_id>/repository/audit/", repos.AuditLogView.as_view(), name="repo-audit"),
    path(
        "projects/<int:project_id>/repository/transfer/", repos.TransferView.as_view(), name="repo-transfer"
    ),
    # Payments after the deposit (A11, #185)
    path(
        "projects/<int:project_id>/payments/",
        payment_lifecycle.ProjectPaymentsView.as_view(),
        name="payments",
    ),
    path(
        "projects/<int:project_id>/final-payment/checkout/",
        payment_lifecycle.FinalCheckoutView.as_view(),
        name="final-checkout",
    ),
    path(
        "projects/<int:project_id>/cancel/",
        payment_lifecycle.CancelProjectView.as_view(),
        name="project-cancel",
    ),
    # Assistant Lead and inactivity on developer projects (NN-39)
    path("projects/<int:project_id>/stewardship/", stewardship.StewardshipView.as_view(), name="stewardship"),
    path(
        "projects/<int:project_id>/assistant-lead/",
        stewardship.AssistantLeadView.as_view(),
        name="assistant-lead",
    ),
    path(
        "projects/<int:project_id>/activity-check/confirm/",
        stewardship.ConfirmActiveView.as_view(),
        name="activity-confirm",
    ),
    path("projects/<int:project_id>/close/", stewardship.CloseProjectView.as_view(), name="project-close"),
    # Jobs (NN-52, #195). "taken/" comes first so it isn't read as an id.
    path("jobs/", jobs.JobsView.as_view(), name="jobs"),
    path("jobs/taken/", jobs.TakenJobsView.as_view(), name="jobs-taken"),
    path("jobs/<int:job_id>/", jobs.JobDetailView.as_view(), name="job"),
    path("jobs/<int:job_id>/take/", jobs.TakeJobView.as_view(), name="job-take"),
    path("jobs/<int:job_id>/submission/", jobs.JobSubmissionView.as_view(), name="job-submission"),
    path(
        "jobs/<int:job_id>/submission/file/", jobs.JobSubmissionFileView.as_view(), name="job-submission-file"
    ),
    path("jobs/<int:job_id>/approve/", jobs.ApproveJobView.as_view(), name="job-approve"),
]
