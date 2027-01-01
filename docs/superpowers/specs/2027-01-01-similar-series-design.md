# Similar series on the show page

**Why:** looking back at a show, you want others like it to recommend to a friend.

**Goals:** up to 6 shows from your own library that you can vouch for, with the genres they share.
**Non-goals:** shows outside the library, hand-picked pairs, a share button.
**Anti-goals:** anything to maintain; a slow or offline-broken show page.

## Approaches

1. **From the library, by genre (chosen).** Instant, offline, and you have seen what it suggests. Weaker for shows with common genre mixes.
2. **MyAnimeList recommendations.** Finds new shows, but depends on Jikan, which timed out on 2027-01-01.

It runs in the browser (`data/similar.ts`): the show page already loads `/api/series/` with genres, studios, status and ratings, so an endpoint would only repeat that.

## Rules

- Candidates: every other show with at least one release that is not Plan to watch, sharing at least one genre.
- Match: weight of the shared genres ÷ weight of all genres of the two shows. A genre's weight is `ln(1 + shows / shows with the genre)`, so Psychological counts more than Comedy.
- Ties: shares a studio, then finished (every release completed), then higher score, then title.
- Under each cover: the shared genres, rarest first, at most 3.
- On the Overview, just after Characters. Each cover opens its show.
- No genres on this show: "Add genres to <title>" opens Edit show. Nothing in common with the library: say so.

## Left to the builder

Layout: 6 covers across on desktop, 3 on a phone, reusing the Library's cover cards.
