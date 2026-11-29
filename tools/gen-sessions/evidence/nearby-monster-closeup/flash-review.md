# Blind camera ray visibility

C bhit calls tmp_at with DISP_BEAM. tmp_at draws and flushes only when cansee
is true, while bhit still delays at each traversed square. JS's inline camera
branch omitted the visibility check. This candidate adds that check to drawing,
restoration registration and flushing. Animation timing remains unconditional.

The original five closeup recordings are reused unchanged. Both blind camera
setups qualify through actual blindfold equipment and the recorded Blind status.
The old source observation and native baseline are pinned before editing.

The sole 1.774s native batch improves exact cases from three to four of five.
All16 frames in the blind carried-ESP case now match C. The blind worn-ESP
case matches all nine frames before its separate missing-photo-XP difference;
all18 frame cursors match. Every ordinary screen, cursor and RNG stream is
unchanged. The three complete controls, including sighted camera use, are exact.

Original case2 is a zero-photo-XP control but an animation positive for this
separate defect. Its frame hash intentionally changes; its other four stream
hashes and zero-XP behavior remain fixed. Do not describe both old photo-control
outputs as completely unchanged after this change.

No nearby scan, photo eligibility, transient-light cleanup or native input is
changed. Parent must combine this scoped change with the separately qualified
closeup candidate and rerun full verification before publication.
