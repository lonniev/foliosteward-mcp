- A Task holds its instructions (`description`), the crew whose work it is
  (`crew`), and the labor expected (`estimated_hours`). `save_task` takes all
  three, `list_tasks` can be narrowed to one crew, and the Task form shows them.
- The `assign-crew-work` playbook turns a spoken request for a chore into a
  Task: the place, the crew, the person, the day it is due, and the estimate.
