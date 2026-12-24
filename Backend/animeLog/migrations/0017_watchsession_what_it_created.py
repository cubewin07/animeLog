from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('animeLog', '0016_watchsession_progress_before'),
    ]

    operations = [
        migrations.AddField(
            model_name='watchsession',
            name='added_thought',
            field=models.BooleanField(editable=False, help_text='This session wrote its thought into the episode note, so unlog may take it out (empty: unknown)', null=True),
        ),
        migrations.AddField(
            model_name='watchsession',
            name='set_rating',
            field=models.BooleanField(editable=False, help_text="This session set the movie's rating, so unlog may clear it (empty: unknown)", null=True),
        ),
    ]
