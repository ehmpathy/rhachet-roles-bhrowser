# F8 — refute two experience-coverage blockers (i005) that cite content as absent which the files hold

## .the fork

the experience-coverage lane, on its last budgeted round (3/3), raised two blockers. each claims the target lacks text the target holds. the reviewer conditions one itself: "if the excerpt is simply truncated and the file actually contains a full narrative and timeline ... this point is moot".

| option | verdict | why |
|---|---|---|
| dispute both, with the file text quoted | **taken** | each claim is false on the file; a concession would commit to a fix that has no object |
| concede and re-edit the files anyway | rejected | no edit can add text that is already there; the round would re-raise the same misread |

## .the evidence, read from disk after the review

- **blocker.1** says case=11's `## .narrative` is empty and the [t2]–[t4] timeline is absent. `1.vision.experience.case=11.clone-turns-shown.md` L9 holds the narrative ("a clone in a ghost session hits a captcha ... the browser appears at a moment he chose."); L13–22 hold a timeline [t0]–[t5], with the fail-safe at [t2] (exit 2, ConstraintError, "ask him to run: ...") and [t3] ("no window appears on his screen").
- **blocker.2** says case=5's header still reads `cells: #1, #2 · sharp × criti`. `1.vision.experience.case=5.invalid-display-value.md` L3 reads `cells: #1, #2 · #1 sharp × criti · #2 sharp × alter`.

the scope log (`input.scope.json`) lists both files as targets, so they were in scope. the misread is the reviewer's view of them, not their content.

## .rework

clean: should a human read either file and find it lacks what is quoted above, the fix is a text edit.

## .risk — low

a review-process call about two vision documents. if the refutation is wrong, the fix is a text edit to a case file; no code, contract, or data is touched.

## .confidence — 95%

the quotes come from disk after the review. the residual 5%: whether the reviewer saw an older version. both edits landed before i004's re-arrival, and i004 raised neither point.

## .verdict

—
