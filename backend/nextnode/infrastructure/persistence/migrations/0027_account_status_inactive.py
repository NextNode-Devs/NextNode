# NN-48 (#191): A0's account state "paused" is renamed "inactive" (deactivated
# by its owner). Existing rows are moved before the new constraint is added.

from django.db import migrations, models


def paused_to_inactive(apps, schema_editor):
    apps.get_model("nextnode", "AccountModel").objects.filter(status="paused").update(status="inactive")


def inactive_to_paused(apps, schema_editor):
    apps.get_model("nextnode", "AccountModel").objects.filter(status="inactive").update(status="paused")


class Migration(migrations.Migration):
    dependencies = [
        ("nextnode", "0026_interest_handover"),
    ]

    operations = [
        migrations.RemoveConstraint(model_name="accountmodel", name="account_status_valid"),
        migrations.RunPython(paused_to_inactive, inactive_to_paused),
        migrations.AddConstraint(
            model_name="accountmodel",
            constraint=models.CheckConstraint(
                condition=models.Q(("status__in", ["active", "inactive", "deleted"])),
                name="account_status_valid",
            ),
        ),
    ]
