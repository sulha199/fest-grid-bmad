# Discovery ranking: worked examples (Story 15.1, AD-64 rule 8)

Status: **approved by the owner 2026-12-24.** Fictional events. The items marked "proposed" are approved too.

## User
Saved location with a 10 km radius. Signals: favorite "Konser Rekaan" (Music, Concert) = 5; 12 s read "Kelas Gamelan" (Music, Workshop) = 2; 6 s read "Lari Pagi" (Sports, Race) = 1; calendar "Pengajian Contoh" (Religion only) = 0.

## 1. Interest and the match group
A signal event counts once per candidate, however many categories or types they share.

| Event | Category, type | Distance | Starts in | Interest | Group position |
|---|---|---|---|---|---|
| A | Music, Concert | 3 km | 12 days | 5 + 2 = 7 | 1 (interest and area) |
| B | Art, Workshop | 4 km | 20 days | 2 | 2 (interest and area) |
| D | Sports, Race | 6 km | 5 days | 1 | 3 (interest and area) |
| C | Music, Concert | 40 km | 9 days | 7 | 4 (interest only) |
| E | Art, Exhibition | 2 km | 3 days | 0 | 5 (area only) |
| F | Food, Bazaar | 25 km | 2 days | 0 | not in the group |
| G | Religion only | 1 km | 4 days | 0 | 6 (area only; no interest) |

## 2. The mix in every 10 cards (proposed slot order)
M = match, S = starts within 7 days, N = newly posted, X = exploration: `M M S M N M S M X M`. An event is used once, by the first slot that takes it. An empty group gives its slot to the match group, then to the next by date.

## 3. Account cap
Match order A1, A2, A3, B (A1 to A3 from one account). Slots take A1, A2, B; A3 waits until fewer than 2 of that account are in the last 10 cards. If nothing else is left, A3 is placed anyway.

## 4. Religion and holiday cap (proposed window)
At most 2 of any 10 cards (20%), checked like the account cap, and giving way only when nothing else is left.

## 5. Lowered category (proposed formula)
3 Music events marked not interested within 7 days: the points of every signal event that shares **Music** with a candidate are halved. A and C: 2.5 + 1 = 3.5. B stays 2 (it shares only the Workshop type). A still leads; Music is weaker, not hidden.

## 6. Discovered events
A was returned by the Discovery query, starts in 12 days and was never opened: it goes below every undiscovered candidate. F was returned but starts in 2 days: it does not move.

## 7. Returning user: 4 old and 6 anonymous (proposed slot order)
`O N O N N O N O N N` (O = old bucket, N = anonymous). A repeat is skipped and the same source gives its next event.

## 8. Anonymous list with a location
Input order: P (week 1, 50 km), Q (week 1, 5 km), R (week 2, 2 km), S (week 1, 10 km). Result: Q, S, P, R. Week first, then within 30 km, then the original position.

## 9. No signal
In area by start date, then the rest by start date. With no area: start date only.

## 10. Month-only date (FR147, AD-64 rule 9)
H "May 2027" is stored as 1 May with month precision. On 28 April it is not "starting soon". In the week order it comes after the events that have a real day in that week.

## 11. A stored list accumulates (AD-64 rule 2), user and anonymous
Yesterday `A B C D`. A has ended. Today's build is `E C F B`. New list: `E F B C D` (new ones E and F on top, then the earlier order without A), cut at 600.
A signed-in user's list instead: today `E F G H I J K L`, previous `M B N`, nothing discovered gives `E F M G H B I J N K L` (slots `N N O N N O N N O N`). If F was discovered (and starts in more than 3 days), it goes last.
