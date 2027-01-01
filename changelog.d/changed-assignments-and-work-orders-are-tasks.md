- Assignments and work orders are now one record, a Task: who does what, to
  which asset or place, by when, following which SOP. The Steward lens has one
  Tasks page where they can be added, edited, and finished, and old links open
  it. Existing records move over with their ids, and refs to them still work.
- `list_tasks` and `save_task` replace the five dispatch and work-order tools.
  `complete_sop` takes `create_task` in place of `create_work_order`.
- A Task keeps the day it was finished.
