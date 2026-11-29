The complete C sounds.c responsive_mon_at (1413-1424) and tiphat
(1428-1537), pickup.c tip_ok (3480-3499), choose_tip_container_menu
(3507-3558) and dotip (3562-3678) were read. Current JS has no tiphat or
responsive_mon_at and dotip omits the worn-helmet branch. No patch yet.

C checks curse before requesting direction, preserves the old bknown-based
return value for cancellation and a cursed item, and uses one turn after a
direction is accepted. Vertical/self cases return before monster scanning.
The full owner scans up to BOLT_LIM+1, distinguishes visible, invisible and
hallucinatory statues, respects sight/response and worm tails, clears waiting
strategy and handles peaceful/hostile humanoids and adjacent audible animals.
All these branches must be ported; this initial family does not claim monster,
steed, Deaf, invisibility, hallucination, curse-learning or terrain coverage.

The shared cursed helper was read in full (C do_wear.c1893-1916, JS2053-2074),
and helm_simple_name (C objnam.c5513-5531, JS do_wear.js1832-1837) was reviewed.
No helper changes are proposed. Existing item selection accepts a hat or an
apple as a downplayed choice. Source-probe snapshots will establish actual
inventory slots and wear state before #tip, not infer them from wished text.
The character tuple is copied from maintained chat-speech-guards case4.
The ordinary wish/wear route is also covered by helmet-effects; these new
inputs are fixed in advance and have not been tested. No seed search.

Run one 512MiB/55s sequential observed/plain/deferred batch. Keep complete
five-stream hashes for all seven cases, including both whole negatives.
Any failed producer or early exit is retained without adaptive key changes.
Only after producer qualification may original C be recorded once from these
exact seven tuples. Runtime changes and C execution are not part of this batch.
