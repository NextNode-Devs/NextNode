"""Portfolio use cases (#2): view a developer's portfolio, edit your own.

Links are shown exactly as the developer entered them. Nothing here, or in what
it returns, says or implies that a link is "verified"."""

from __future__ import annotations

from dataclasses import dataclass, field, replace

from nextnode.application.access import AccessPolicy, ResourceRef
from nextnode.application.accounts.dto import SkillView
from nextnode.application.accounts.lifecycle_ports import AccountStatuses
from nextnode.application.accounts.ports import (
    DeveloperPortfolio,
    PortfolioRepository,
    SkillRepository,
    UnitOfWork,
)
from nextnode.application.accounts.reachability import ensure_profile_open
from nextnode.application.ports import Actor
from nextnode.domain.accounts import ExperienceEntry, Portfolio, PortfolioProject
from nextnode.domain.errors import ForbiddenError, NotFoundError

NO_PORTFOLIO = "Only developer accounts have a portfolio."
NOT_FOUND = "We couldn't find that developer."


@dataclass(frozen=True)
class ProjectLinkView:
    title: str
    repository_url: str
    demo_url: str | None
    role: str
    description: str

    @classmethod
    def of(cls, project: PortfolioProject) -> ProjectLinkView:
        return cls(project.title, project.repository_url, project.demo_url, project.role, project.description)


@dataclass(frozen=True)
class ExperienceView:
    kind: str  # work | education | certification | achievement
    title: str
    organization: str
    period: str
    description: str

    @classmethod
    def of(cls, entry: ExperienceEntry) -> ExperienceView:
        return cls(entry.kind.value, entry.title, entry.organization, entry.period, entry.description)


@dataclass(frozen=True)
class PortfolioView:
    account_id: int
    display_name: str
    avatar_url: str | None
    headline: str
    bio: str
    github_username: str | None
    github_url: str | None
    skills: list[SkillView]
    projects: list[ProjectLinkView]
    resume_url: str | None
    is_available: bool
    location: str
    linkedin_url: str | None
    website_url: str | None
    experience: list[ExperienceView]
    is_owner: bool  # drives the edit controls; the API enforces ownership on its own

    @classmethod
    def of(cls, found: DeveloperPortfolio, actor: Actor) -> PortfolioView:
        portfolio = found.portfolio
        profile = portfolio.profile
        username = profile.github_username
        return cls(
            account_id=found.account_id,
            display_name=found.display_name,
            avatar_url=found.avatar_url or None,
            headline=profile.headline,
            bio=profile.bio,
            github_username=username,
            github_url=f"https://github.com/{username}" if username else None,
            skills=[SkillView.of(skill) for skill in profile.skills],
            projects=[ProjectLinkView.of(p) for p in portfolio.projects],
            resume_url=portfolio.resume_url,
            is_available=portfolio.is_available,
            location=portfolio.location,
            linkedin_url=portfolio.linkedin_url,
            website_url=portfolio.website_url,
            experience=[ExperienceView.of(e) for e in portfolio.experience],
            is_owner=found.account_id == actor.account_id,
        )


@dataclass(frozen=True)
class ProjectLinkInput:
    title: str
    repository_url: str
    demo_url: str | None = None
    role: str = ""
    description: str = ""


@dataclass(frozen=True)
class ExperienceInput:
    kind: str
    title: str
    organization: str = ""
    period: str = ""
    description: str = ""


@dataclass(frozen=True)
class PortfolioCommand:
    """The whole portfolio: a save replaces every field."""

    headline: str
    bio: str
    github_username: str | None
    skills: list[str]
    projects: list[ProjectLinkInput]
    resume_url: str | None
    is_available: bool
    location: str = ""
    linkedin_url: str | None = None
    website_url: str | None = None
    experience: list[ExperienceInput] = field(default_factory=list)


class GetPortfolio:
    """Any signed-in, onboarded user may view a developer's portfolio. A client
    account has none, so its id answers 404 like an unknown one."""

    def __init__(
        self, portfolios: PortfolioRepository, policy: AccessPolicy, statuses: AccountStatuses | None = None
    ) -> None:
        self._portfolios = portfolios
        self._policy = policy
        self._statuses = statuses

    def execute(self, actor: Actor, account_id: int) -> PortfolioView:
        self._policy.check(actor, "read", ResourceRef("portfolio", account_id))
        found = self._portfolios.get(account_id)
        if found is None:
            raise NotFoundError(NOT_FOUND)
        if account_id != actor.account_id:
            ensure_profile_open(self._statuses, account_id)  # NN-48
        return PortfolioView.of(found, actor)


class UpdatePortfolio:
    """Only the owner may edit a portfolio; anyone else gets 403, whether or not
    the id exists, so the refusal reveals nothing."""

    def __init__(
        self,
        portfolios: PortfolioRepository,
        skills: SkillRepository,
        policy: AccessPolicy,
        uow: UnitOfWork,
    ) -> None:
        self._portfolios = portfolios
        self._skills = skills
        self._policy = policy
        self._uow = uow

    def execute(self, actor: Actor, account_id: int, command: PortfolioCommand) -> PortfolioView:
        self._policy.check(actor, "edit", ResourceRef("portfolio", account_id))
        with self._uow.atomic():
            if self._portfolios.get(account_id) is None:
                raise ForbiddenError(NO_PORTFOLIO)
            portfolio = Portfolio.create(
                headline=command.headline,
                bio=command.bio,
                github_username=command.github_username,
                skills=command.skills,
                projects=[
                    (p.title, p.repository_url, p.demo_url, p.role, p.description) for p in command.projects
                ],
                resume_url=command.resume_url,
                is_available=command.is_available,
                location=command.location,
                linkedin_url=command.linkedin_url,
                website_url=command.website_url,
                experience=[
                    (e.kind, e.title, e.organization, e.period, e.description) for e in command.experience
                ],
            )
            stored_skills = tuple(self._skills.upsert_many(list(portfolio.profile.skills)))
            portfolio = replace(portfolio, profile=replace(portfolio.profile, skills=stored_skills))
            return PortfolioView.of(self._portfolios.save(account_id, portfolio), actor)
