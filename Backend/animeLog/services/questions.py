"""Writing questions for an empty box (issue #18).

`animeLog/reflection_questions.json` is the one place they are written. The app asks for them here,
and `manage.py sync_questions` copies them into the `animelog-journal` skill (a test keeps them equal).
"""

import json
from functools import lru_cache
from pathlib import Path

QUESTIONS_FILE = Path(__file__).resolve().parent.parent / "reflection_questions.json"
KINDS = ("lesson", "episode", "rewatch", "character", "moment", "letter")
KIND_TITLES = {
    "lesson": "After a season or movie",
    "episode": "After an episode",
    "rewatch": "After a rewatch",
    "character": "For a character's *why*",
    "moment": "For why a moment matters",
    "letter": "Before starting (a letter to your future self)",
}


@lru_cache(maxsize=1)
def all_questions() -> tuple[dict, ...]:
    return tuple(json.loads(QUESTIONS_FILE.read_text(encoding="utf-8")))


def _starts_with(names, value):
    return any(value.casefold().startswith(name.casefold()) for name in names)


def questions_for(kind, *, title="", genres=(), character="", episode=None) -> list[str]:
    """Questions for one box, the most specific first: this title or character, its genres, then any."""
    genres = {g.casefold() for g in genres}
    ranked = []
    for question in all_questions():
        if kind not in question["for"]:
            continue
        specific = 0
        if "titles" in question:
            if not _starts_with(question["titles"], title):
                continue
            # A question about one character only fits that character's own box
            if kind == "character" and not any(
                name.casefold() in character.casefold() for name in question.get("characters", [])
            ):
                continue
            specific = 2
        elif "genres" in question:
            if not genres & {g.casefold() for g in question["genres"]}:
                continue
            specific = 1
        text = question["text"]
        if "{character}" in text and not character:
            text = text.replace("{character}", "this character")
        if "{episode}" in text and episode is None:
            text = text.replace("episode {episode}", "this episode")
        text = text.replace("{title}", title or "this show").replace("{character}", character)
        ranked.append((-specific, text.replace("{episode}", str(episode))))
    ranked.sort(key=lambda item: item[0])
    return [text for _, text in ranked]


START = "<!-- questions:start (written by manage.py sync_questions; edit Backend/animeLog/reflection_questions.json) -->"
END = "<!-- questions:end -->"


def as_markdown() -> str:
    """The question bank as the skill shows it."""
    lines = [START]
    for kind in KINDS:
        lines += ["", f"### {KIND_TITLES[kind]}", ""]
        for question in all_questions():
            if question["for"][0] != kind:
                continue
            about = question.get("titles") or question.get("genres")
            lines.append(f"- {question['text']}" + (f" *({', '.join(about)})*" if about else ""))
    return "\n".join([*lines, "", END])


def with_questions(document: str) -> str:
    """`document` with its question bank replaced, or added at the end."""
    if START in document and END in document:
        before, rest = document.split(START, 1)
        return before + as_markdown() + rest.split(END, 1)[1]
    return document.rstrip() + "\n\n---\n\n## 5. Question Bank (shared with the app)\n\n" + as_markdown() + "\n"
