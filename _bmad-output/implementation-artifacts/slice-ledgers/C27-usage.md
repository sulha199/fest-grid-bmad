# Usage of slice C27

Written by the pipeline (tokens of every child and decider, and of the root session). One section per mailbox, that is per root container; costs marked "~" or "estimate" are not bills.

## Mailbox d99040f0

Last written 2027-01-02 by batch s-C27.

- 18.1/bmad-create-story: turns=35 cost_usd=1.24 | claude-sonnet-5-5: input=50 cache_write=172389 cache_read=2524119 output=29779
- 18.1/bmad-dev-story: turns=56 cost_usd=1.37 | claude-sonnet-5-5: input=98 cache_write=136976 cache_read=5469223 output=27620
- 18.1/bmad-code-review: turns=44 cost_usd=0.21 | claude-sonnet-5-5: input=20 cache_write=9719 cache_read=1224632 output=4777
- C27/review1: turns=8 cost_usd=1.55 | claude-sonnet-5-5: input=110 cache_write=316623 cache_read=2953198 output=32550
- children total (create, dev, review, fix): sessions=4 turns=143 tokens=12.90M cost_usd=4.37
- 18.1/decider-gate-mye0tsff-1: turns=6 cost_usd=0.24 | claude-haiku-5-5: input=1835 cache_write=0 cache_read=0 output=25 | claude-sonnet-5-5: input=10 cache_write=50274 cache_read=162566 output=1826
- 18.1/decider-review-question-mye3k8dg-2: turns=4 cost_usd=0.18 | claude-haiku-5-5: input=2232 cache_write=0 cache_read=0 output=21 | claude-sonnet-5-5: input=8 cache_write=38204 cache_read=104943 output=1270
- deciders subtotal (overhead): calls=2 tokens=0.36M cost_usd=0.41
- orchestrator (session 6af92d93, whole session): requests=53 avg_context=131145 | claude-sonnet-5-6: input=124 cache_write=91433 cache_read=6859108 output=17907
- overhead (orchestrator + deciders): tokens=7.33M; overhead / children = 0.57 (target below 1)
- cost, recorded + estimated (US$): children 4.37, deciders 0.41, orchestrator ~2.51 (estimate: its tokens at the batch's own rate of US$0.361 per M tokens; the transcript holds no cost); all-in 7.30; overhead / children by cost = 0.67
- lines changed (added + deleted, 10 commit(s)): source=7,171 (code 6,889, tests 282); not counted: docs 471, generated 0
- lines per M tokens: children 556; all-in 354
- lines per US$: children 1640.5; all-in 982.9 | US$ per 1,000 lines: children 0.61; all-in 1.02
