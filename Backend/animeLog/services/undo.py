"""Undo for deletes.

`delete_with_undo` deletes like `QuerySet.delete()`, but first keeps every row
the delete removes (cascades included) and every foreign key it sets to NULL.
`restore` puts them all back with their old ids, so links, ranks and lists
come back as they were. Batches are kept for KEEP_FOR, then pruned.

Images are never deleted this way: deleting an Image removes its file.
"""

from datetime import timedelta

from django.apps import apps
from django.core import serializers
from django.db import DEFAULT_DB_ALIAS, IntegrityError, connection, transaction
from django.db.models import F, QuerySet
from django.db.models.deletion import Collector
from django.utils import timezone

from ..models import DeletedBatch, Image, RankEntry

KEEP_FOR = timedelta(hours=1)


class CannotRestore(Exception):
    """Something it depended on is gone, or something new took its place."""


def _prune():
    DeletedBatch.objects.filter(created_at__lt=timezone.now() - KEEP_FOR).delete()


@transaction.atomic
def delete_with_undo(objs, label: str) -> str:
    """Delete `objs` (instances or a queryset) and return the token that undoes it."""
    collector = Collector(using=DEFAULT_DB_ALIAS, origin=objs)
    collector.collect(objs)
    collector.sort()

    rows = [obj for instances in collector.data.values() for obj in instances]
    # Fast deletes are rows nothing listens for: m2m links, list items, rank entries.
    rows += [obj for qs in collector.fast_deletes for obj in qs]
    if any(isinstance(obj, Image) for obj in rows):
        raise ValueError("Images can't be deleted with undo: their files would be gone.")

    nulled = []
    for (field, _value), batches in collector.field_updates.items():
        for batch in batches:
            pks = batch.values_list("pk", flat=True) if isinstance(batch, QuerySet) else [o.pk for o in batch]
            model = batch.model if isinstance(batch, QuerySet) else type(batch[0])
            values = dict(model.objects.filter(pk__in=list(pks)).values_list("pk", field.attname))
            nulled += [[model._meta.label, pk, field.attname, value] for pk, value in values.items()]

    # Collector order deletes children first; restore inserts in reverse.
    payload = serializers.serialize("json", list(reversed(rows)))
    batch = DeletedBatch.objects.create(label=label[:255], payload=payload, nulled=nulled)
    collector.delete()
    _prune()
    return str(batch.token)


def _make_room(entry: RankEntry):
    """Open the old position again: what moved up when it left moves back down."""
    RankEntry.objects.filter(kind=entry.kind, position__gte=entry.position).exclude(pk=entry.pk).update(
        position=F("position") + 1
    )


def _close_gaps(kinds):
    for kind in kinds:
        changed = []
        for index, entry in enumerate(RankEntry.objects.filter(kind=kind).order_by("position", "id")):
            if entry.position != index:
                entry.position = index
                changed.append(entry)
        RankEntry.objects.bulk_update(changed, ["position"])


def restore(token) -> DeletedBatch:
    """Put back what the batch removed. Raises DeletedBatch.DoesNotExist or CannotRestore."""
    _prune()
    batch = DeletedBatch.objects.get(token=token)
    objects = list(serializers.deserialize("json", batch.payload))
    entries = sorted(
        (o for o in objects if isinstance(o.object, RankEntry)), key=lambda o: o.object.position
    )
    others = [o for o in objects if not isinstance(o.object, RankEntry)]
    tables = {o.object._meta.db_table for o in objects}
    try:
        with transaction.atomic():
            for obj in others:
                # m2m links are rows in the payload, so don't set them twice.
                obj.save(save_m2m=False)
            for obj in entries:
                _make_room(obj.object)
                obj.save(save_m2m=False)
            _close_gaps({o.object.kind for o in entries})
            for label, pk, attname, value in batch.nulled:
                model = apps.get_model(label)
                model.objects.filter(pk=pk, **{attname: None}).update(**{attname: value})
                tables.add(model._meta.db_table)
            connection.check_constraints(table_names=sorted(tables))
            batch.delete()
    except IntegrityError as exc:
        raise CannotRestore(str(exc)) from exc
    return batch
