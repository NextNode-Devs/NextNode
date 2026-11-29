"""The daily GitHub check (#199): re-sync every linked repository with its team
(expired Jobs access ends, failed changes are retried) and flag anyone with
access who isn't on the team. Run it once a day (a scheduler or cron)."""

from django.core.management.base import BaseCommand

from nextnode.infrastructure.container import get_container


class Command(BaseCommand):
    help = "Bring every project repository's access in line with its team, and flag outsiders."

    def handle(self, *args, **options) -> None:
        flagged = get_container().repos.daily_check.run()
        for project_id, logins in flagged.items():
            self.stdout.write(f"project {project_id}: not on the team: {', '.join(logins)}")
        self.stdout.write(self.style.SUCCESS(f"Checked; {len(flagged)} project(s) flagged."))
