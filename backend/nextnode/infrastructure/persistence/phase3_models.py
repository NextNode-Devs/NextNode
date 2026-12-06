"""Registers the Phase 3 tables with Django: ``models.py`` imports this one
module, so each slice adds a line here instead of to ``models.py`` (500-line
limit). Import a model from its own module, not from here."""

from nextnode.infrastructure.persistence.closing_models import FinalApprovalModel, ShippedProjectModel
from nextnode.infrastructure.persistence.feature_change_models import (
    FeatureChangeModel,
    FeatureChangeSeenModel,
)
from nextnode.infrastructure.persistence.interest_models import HandoverModel, InterestRequestModel
from nextnode.infrastructure.persistence.invite_link_models import InviteLinkModel
from nextnode.infrastructure.persistence.milestone_models import MilestoneModel, MilestoneReviewModel
from nextnode.infrastructure.persistence.notification_models import (
    NotificationModel,
    NotificationSettingModel,
)
from nextnode.infrastructure.persistence.rating_models import RatingModel
from nextnode.infrastructure.persistence.replacement_models import LeadProposalModel, OfferCoSignatureModel
from nextnode.infrastructure.persistence.repo_models import (
    GitHubDeliveryModel,
    GitHubInstallationModel,
    JobGrantModel,
    LinkedRepositoryModel,
    NdaAcceptanceModel,
    ProjectInstallationModel,
    RepoAccessModel,
    RepoAuditModel,
    RepoEventModel,
)
from nextnode.infrastructure.persistence.star_models import ProjectStarModel
from nextnode.infrastructure.persistence.workspace_models import ProjectUpdateModel, VideoLinkModel

__all__ = [
    "FeatureChangeModel",
    "FeatureChangeSeenModel",
    "FinalApprovalModel",
    "GitHubDeliveryModel",
    "GitHubInstallationModel",
    "HandoverModel",
    "InterestRequestModel",
    "InviteLinkModel",
    "JobGrantModel",
    "LeadProposalModel",
    "LinkedRepositoryModel",
    "MilestoneModel",
    "MilestoneReviewModel",
    "NdaAcceptanceModel",
    "NotificationModel",
    "NotificationSettingModel",
    "OfferCoSignatureModel",
    "ProjectInstallationModel",
    "ProjectStarModel",
    "ProjectUpdateModel",
    "RatingModel",
    "RepoAccessModel",
    "RepoAuditModel",
    "RepoEventModel",
    "ShippedProjectModel",
    "VideoLinkModel",
]
