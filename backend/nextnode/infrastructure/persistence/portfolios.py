"""Django adapter for ``PortfolioRepository`` (#2). ORM models never leave this
module."""

from django.db import transaction
from django.db.models import Q
from django.db.models.functions import Lower

from nextnode.application.accounts.directory import DirectoryPage, DirectoryQuery
from nextnode.application.accounts.ports import DeveloperPortfolio
from nextnode.domain.accounts import (
    AccountStatus,
    DeveloperProfile,
    ExperienceEntry,
    ExperienceKind,
    Portfolio,
    PortfolioProject,
    SkillName,
)
from nextnode.infrastructure.persistence.models import (
    AccountModel,
    DeveloperProfileModel,
    PortfolioProjectModel,
    SkillModel,
)
from nextnode.infrastructure.persistence.portfolio_experience_models import PortfolioExperienceModel


def portfolio_from_row(row: DeveloperProfileModel) -> Portfolio:
    """Maps a profile row to the entity. Prefetch ``skills``, ``projects`` and
    ``experience`` when mapping many rows."""
    return Portfolio(
        profile=DeveloperProfile(
            headline=row.headline,
            bio=row.bio,
            github_username=row.github_username or None,
            skills=tuple(SkillName(s.key, s.label) for s in sorted(row.skills.all(), key=lambda s: s.key)),
        ),
        projects=tuple(
            PortfolioProject(
                title=p.title,
                repository_url=p.repository_url,
                demo_url=p.demo_url or None,
                role=p.role,
                description=p.description,
            )
            for p in sorted(row.projects.all(), key=lambda p: p.position)
        ),
        resume_url=row.resume_url or None,
        is_available=row.is_available,
        location=row.location,
        linkedin_url=row.linkedin_url or None,
        website_url=row.website_url or None,
        experience=tuple(
            ExperienceEntry(ExperienceKind(e.kind), e.title, e.organization, e.period, e.description)
            for e in sorted(row.experience.all(), key=lambda e: e.position)
        ),
    )


def developer_portfolio_from_row(row: DeveloperProfileModel) -> DeveloperPortfolio:
    """Needs ``account`` selected alongside the row."""
    return DeveloperPortfolio(
        row.account_id,
        row.account.display_name,
        portfolio_from_row(row),
        row.account.created_at,
        row.account.avatar_url,
    )


class DjangoPortfolioRepository:
    def get(self, account_id: int) -> DeveloperPortfolio | None:
        row = (
            DeveloperProfileModel.objects.select_related("account")
            .prefetch_related("skills", "projects", "experience")
            .filter(account_id=account_id)
            .first()
        )
        return developer_portfolio_from_row(row) if row else None

    def save(self, account_id: int, portfolio: Portfolio) -> DeveloperPortfolio:
        profile = portfolio.profile
        with transaction.atomic():
            row = DeveloperProfileModel.objects.select_for_update().get(account_id=account_id)
            row.headline = profile.headline
            row.bio = profile.bio
            row.github_username = profile.github_username or ""
            row.resume_url = portfolio.resume_url or ""
            row.is_available = portfolio.is_available
            row.location = portfolio.location
            row.linkedin_url = portfolio.linkedin_url or ""
            row.website_url = portfolio.website_url or ""
            row.save()
            row.skills.set(SkillModel.objects.filter(key__in=[s.key for s in profile.skills]))
            row.projects.all().delete()
            PortfolioProjectModel.objects.bulk_create(
                PortfolioProjectModel(
                    developer=row,
                    position=i,
                    title=p.title,
                    repository_url=p.repository_url,
                    demo_url=p.demo_url or "",
                    role=p.role,
                    description=p.description,
                )
                for i, p in enumerate(portfolio.projects)
            )
            row.experience.all().delete()
            PortfolioExperienceModel.objects.bulk_create(
                PortfolioExperienceModel(
                    developer=row,
                    position=i,
                    kind=e.kind.value,
                    title=e.title,
                    organization=e.organization,
                    period=e.period,
                    description=e.description,
                )
                for i, e in enumerate(portfolio.experience)
            )
        stored = self.get(account_id)
        assert stored is not None  # the row was locked and updated above
        return stored


class DjangoDeveloperSearch:
    """The directory query (#2). Only developer profiles are searched, so a
    client account can never appear; the role filter makes that explicit."""

    def search(self, query: DirectoryQuery, offset: int, limit: int) -> DirectoryPage:
        rows = DeveloperProfileModel.objects.filter(
            account__role=AccountModel.Role.DEVELOPER,
            account__status=AccountStatus.ACTIVE.value,  # deactivated and deleted accounts aren't listed (A0)
        )
        if query.text:
            rows = rows.filter(
                Q(account__display_name__icontains=query.text) | Q(headline__icontains=query.text)
            )
        for key in query.skill_keys:
            # One join per skill: a developer must have every selected skill.
            rows = rows.filter(skills__key=key)
        if query.available_only:
            rows = rows.filter(is_available=True)
        total = rows.count()
        page = (
            rows.select_related("account")
            .prefetch_related("skills", "projects", "experience")
            .order_by(Lower("account__display_name"), "account_id")[offset : offset + limit]
        )
        return DirectoryPage([developer_portfolio_from_row(row) for row in page], total)
