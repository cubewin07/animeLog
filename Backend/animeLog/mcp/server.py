"""
MCPServer instance for AnimeLog.

Registers all journaling, franchise management, and progress tracking tools,
along with resources and prompts conforming to the Streamable HTTP standard.
"""

from mcp.server import MCPServer
from . import moment_tools, tools, resources, prompts

# Create the MCP Server instance
mcp_server = MCPServer(
    name="AnimeLog Journal",
    instructions=(
        "You are the personal secretary and journal assistant for AnimeLog. "
        "The user's journal is not just a catalog, but a sanctuary for memories, reflections, "
        "and life lessons learned from watching anime. "
        "Help the user log franchises, record seasons and movies, correct progress with update_anime_progress when needed, "
        "save memorable quotes and lessons in notes, record rewatch passes, and catalog favorite characters. "
        "Save and edit scenes, lines and character moments with add_moment / update_moment, "
        "run the episode clock with start_watch_session / finish_watch_session or log directly with log_episode, "
        "amend an episode's score or thought with amend_episode and undo a log with unlog_episode, "
        "keep rankings and custom lists with get_ranking / place_in_ranking and the rank-list tools "
        "(list_rank_lists, create_rank_list, rename_rank_list, add_to_rank_list, remove_from_rank_list), "
        "build a yearly summary with get_recap, "
        "read the unified journal feed with get_journal and full Me stats with get_stats, "
        "undo recent deletes or removals for an hour with undo_delete, "
        "and export a full JSON backup with export_journal_backup. "
        "Always search first if you are unsure if a series already exists."
    ),
    version="1.5.0",
)

# ---------------------------------------------------------------------------
# Register Tools
# ---------------------------------------------------------------------------

# Exploration & Search
mcp_server.add_tool(tools.search_journal)
mcp_server.add_tool(tools.get_journal)
mcp_server.add_tool(tools.get_stats)
mcp_server.add_tool(tools.get_journal_overview)
mcp_server.add_tool(tools.get_series_detail)
mcp_server.add_tool(tools.list_genres_and_studios)
mcp_server.add_tool(tools.add_genre)
mcp_server.add_tool(tools.add_studio)

# External Intelligence & Smart Import
mcp_server.add_tool(tools.lookup_external_metadata)
mcp_server.add_tool(tools.smart_log_anime)
mcp_server.add_tool(tools.get_taste_and_lessons_synthesis)
mcp_server.add_tool(tools.export_journal_markdown)
mcp_server.add_tool(tools.export_journal_backup)

# Anime Franchises & Progress
mcp_server.add_tool(tools.log_anime_series)
mcp_server.add_tool(tools.update_anime_series)
mcp_server.add_tool(tools.add_anime_season)
mcp_server.add_tool(tools.update_anime_season)
mcp_server.add_tool(tools.add_anime_movie)
mcp_server.add_tool(tools.update_anime_movie)
mcp_server.add_tool(tools.update_anime_progress)
mcp_server.add_tool(tools.add_episode_note)

# Rewatches & Favorite Characters
mcp_server.add_tool(tools.log_rewatch)
mcp_server.add_tool(tools.update_rewatch)
mcp_server.add_tool(tools.add_favorite_character)
mcp_server.add_tool(tools.update_favorite_character)

# Unified Deletion & Undo
mcp_server.add_tool(tools.delete_journal_entry)
mcp_server.add_tool(tools.undo_delete)

# Moments, the episode clock, rankings and rank lists
mcp_server.add_tool(moment_tools.add_moment)
mcp_server.add_tool(moment_tools.update_moment)
mcp_server.add_tool(moment_tools.list_moments)
mcp_server.add_tool(moment_tools.start_watch_session)
mcp_server.add_tool(moment_tools.get_current_watch_session)
mcp_server.add_tool(moment_tools.finish_watch_session)
mcp_server.add_tool(moment_tools.log_episode)
mcp_server.add_tool(moment_tools.amend_episode)
mcp_server.add_tool(moment_tools.unlog_episode)
mcp_server.add_tool(moment_tools.get_ranking)
mcp_server.add_tool(moment_tools.place_in_ranking)
mcp_server.add_tool(moment_tools.remove_from_ranking)
mcp_server.add_tool(moment_tools.list_rank_lists)
mcp_server.add_tool(moment_tools.create_rank_list)
mcp_server.add_tool(moment_tools.rename_rank_list)
mcp_server.add_tool(moment_tools.add_to_rank_list)
mcp_server.add_tool(moment_tools.remove_from_rank_list)
mcp_server.add_tool(moment_tools.get_recap)

# ---------------------------------------------------------------------------
# Register Resources
# ---------------------------------------------------------------------------

@mcp_server.resource("journal://stats")
async def resource_stats() -> str:
    """Current journal statistics shown on Me (counts, episodes/minutes, moments, score spread, top genres/studios)."""
    return await resources.get_stats_resource()


@mcp_server.resource("journal://active")
async def resource_active() -> str:
    """List of anime currently being watched."""
    return await resources.get_active_resource()


@mcp_server.resource("journal://lessons")
async def resource_lessons() -> str:
    """Unified Journal feed: episode thoughts, season/movie lessons, moment whys, character whys and rewatch notes."""
    return await resources.get_lessons_resource()


@mcp_server.resource("journal://taste-profile")
async def resource_taste() -> str:
    """User's taste profile, studio affinities, top genres, and ratings breakdown."""
    return await resources.get_taste_resource()


@mcp_server.resource("journal://markdown-export")
async def resource_markdown() -> str:
    """Full Obsidian-ready Markdown export of the entire journal."""
    return await resources.get_markdown_resource()

# ---------------------------------------------------------------------------
# Register Prompts
# ---------------------------------------------------------------------------

@mcp_server.prompt("socratic_reflection_interview")
def prompt_socratic(title: str = "", media_format: str = "anime") -> str:
    """3-stage Socratic interview to extract a lasting life lesson after finishing a title."""
    return prompts.get_socratic_reflection_prompt(title, media_format)


@mcp_server.prompt("rewatch_perspective_diff")
def prompt_rewatch_diff(title: str = "") -> str:
    """Analyze how perspective shifted between passes on a rewatch."""
    return prompts.get_rewatch_perspective_diff_prompt(title)


@mcp_server.prompt("character_virtue_study")
def prompt_character_virtue(character_name: str = "") -> str:
    """Extract a character's core virtue and philosophical archetype."""
    return prompts.get_character_virtue_prompt(character_name)


@mcp_server.prompt("reflect_on_lessons")
def prompt_reflect(theme: str = "") -> str:
    """Prompt to synthesize and reflect upon lessons in the journal."""
    return prompts.get_reflect_prompt(theme)


@mcp_server.prompt("recommend_from_journal")
def prompt_recommend(preference: str = "") -> str:
    """Prompt to recommend next titles based on past favorites and lessons."""
    return prompts.get_recommend_prompt(preference)
