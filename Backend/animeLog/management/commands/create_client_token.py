"""Management command to mint a scoped ClientToken and print it once."""

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from animeLog.models import CLIENT_TOKEN_SCOPES, DEFAULT_EXTENSION_SCOPES, ClientToken


class Command(BaseCommand):
    help = "Create a scoped ClientToken and print the raw token once."

    def add_arguments(self, parser):
        parser.add_argument("name", help='Label for this token, e.g. "Dia extension"')
        parser.add_argument(
            "--scopes",
            nargs="+",
            default=None,
            help=f"Allowed scopes: {', '.join(CLIENT_TOKEN_SCOPES)}. Defaults to extension scopes.",
        )

    def handle(self, *args, **options):
        scopes = options["scopes"] if options["scopes"] is not None else list(DEFAULT_EXTENSION_SCOPES)
        try:
            token, raw_key = ClientToken.create_token(name=options["name"], scopes=scopes)
        except ValidationError as exc:
            raise CommandError(str(exc)) from exc

        self.stdout.write(f"Created token '{token.name}' (prefix: {token.prefix}, scopes: {', '.join(token.scopes)})")
        self.stdout.write("Copy this token now — it will not be shown again:")
        self.stdout.write(raw_key)
