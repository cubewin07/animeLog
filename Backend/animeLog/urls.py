from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views_undo import UndoView
from .views_context import WorkDaysView
from .views_journal import JournalView
from .views_recap import RecapView
from .views_reflection import LessonRevisionViewSet, QuestionsView
from .views_moments import (
    ClientTokenViewSet,
    ExternalIdViewSet,
    GalleryView,
    MomentViewSet,
    RankListViewSet,
    RankingViewSet,
    SearchView,
    WatchSessionViewSet,
)

from .views import (
    ActivityListView,
    EpisodeNoteViewSet,
    FavoriteCharacterViewSet,
    FolderViewSet,
    GenreViewSet,
    ImageViewSet,
    JournalExportView,
    JournalImportView,
    MALImportView,
    MetadataLookupView,
    MovieViewSet,
    RewatchViewSet,
    SeasonViewSet,
    SeriesViewSet,
    StatsView,
    StudioViewSet,
)

router = DefaultRouter()
router.register(r"folders", FolderViewSet, basename="folder")
router.register(r"images", ImageViewSet, basename="image")
router.register(r"genres", GenreViewSet, basename="genre")
router.register(r"studios", StudioViewSet, basename="studio")
router.register(r"series", SeriesViewSet, basename="series")
router.register(r"seasons", SeasonViewSet, basename="season")
router.register(r"movies", MovieViewSet, basename="movie")
router.register(r"episode-notes", EpisodeNoteViewSet, basename="episode-note")
router.register(r"rewatches", RewatchViewSet, basename="rewatch")
router.register(r"characters", FavoriteCharacterViewSet, basename="character")
router.register(r"moments", MomentViewSet, basename="moment")
router.register(r"sessions", WatchSessionViewSet, basename="watch-session")
router.register(r"rankings", RankingViewSet, basename="ranking")
router.register(r"rank-lists", RankListViewSet, basename="rank-list")
router.register(r"external-ids", ExternalIdViewSet, basename="external-id")
router.register(r"client-tokens", ClientTokenViewSet, basename="client-token")
router.register(r"lessons", LessonRevisionViewSet, basename="lesson")

urlpatterns = [
    path("questions/", QuestionsView.as_view(), name="questions"),
    path("work-days/", WorkDaysView.as_view(), name="work-days"),
    path("activity/", ActivityListView.as_view(), name="activity-list"),
    path("stats/", StatsView.as_view(), name="journal-stats"),
    path("lookup/", MetadataLookupView.as_view(), name="metadata-lookup"),
    path("export/", JournalExportView.as_view(), name="journal-export"),
    path("import/mal/", MALImportView.as_view(), name="mal-import"),
    path("import/json/", JournalImportView.as_view(), name="journal-import"),
    path("gallery/", GalleryView.as_view(), name="gallery"),
    path("journal/", JournalView.as_view(), name="journal-list"),
    path("recap/<int:year>/", RecapView.as_view(), name="journal-recap"),
    path("search/", SearchView.as_view(), name="search"),
    path("undo/<uuid:token>/", UndoView.as_view(), name="undo"),
    path("", include(router.urls)),
]
