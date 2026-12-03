# NN-43 (#186): interest requests, handover, and the project_interest conversation kind.

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nextnode', '0024_repo_first_pull_request'),
    ]

    operations = [
        migrations.AlterField(
            model_name='conversationmodel',
            name='subject_kind',
            field=models.CharField(choices=[('lead_application', 'Lead Application'), ('lead_invitation', 'Lead Invitation'), ('team_candidacy', 'Team Candidacy'), ('project_workspace', 'Project Workspace'), ('project_interest', 'Project Interest'), ('dev_test', 'Dev Test')], max_length=32),
        ),
        migrations.CreateModel(
            name='InterestRequestModel',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('message', models.TextField(max_length=1000)),
                ('status', models.CharField(default='pending', max_length=16)),
                ('lead_requested', models.BooleanField(default=False)),
                ('conversation_id', models.UUIDField(blank=True, null=True)),
                ('created_at', models.DateTimeField()),
                ('decided_at', models.DateTimeField(blank=True, null=True)),
                ('client', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='interest_sent', to='nextnode.accountmodel')),
                ('developer', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='interest_received', to='nextnode.accountmodel')),
                ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='interest_requests', to='nextnode.projectmodel')),
            ],
            options={
                'db_table': 'interest_request',
                'ordering': ('-created_at', '-id'),
                'constraints': [models.CheckConstraint(condition=models.Q(('status__in', ('pending', 'accepted', 'declined'))), name='interest_status_valid'), models.UniqueConstraint(condition=models.Q(('status__in', ('pending', 'accepted'))), fields=('project', 'client'), name='interest_one_live_per_client')],
            },
        ),
        migrations.CreateModel(
            name='HandoverModel',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('price_cents', models.PositiveIntegerField()),
                ('status', models.CharField(default='offered', max_length=16)),
                ('offered_at', models.DateTimeField()),
                ('decided_at', models.DateTimeField(blank=True, null=True)),
                ('client', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='handovers_received', to='nextnode.accountmodel')),
                ('interest', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='handovers', to='nextnode.interestrequestmodel')),
                ('lead', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='handovers_offered', to='nextnode.accountmodel')),
                ('project', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='handovers', to='nextnode.projectmodel')),
            ],
            options={
                'db_table': 'handover',
                'ordering': ('-offered_at', '-id'),
                'constraints': [models.CheckConstraint(condition=models.Q(('status__in', ('offered', 'accepted', 'declined', 'withdrawn'))), name='handover_status_valid'), models.UniqueConstraint(condition=models.Q(('status', 'offered')), fields=('project',), name='handover_one_offered_per_project')],
            },
        ),
    ]
