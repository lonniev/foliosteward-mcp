- An SOP is now a page of markdown: emoji, web links, calendar dates, and links
  to people, places, equipment, Vault files and other SOPs. `save_sop` takes
  `body` and refuses a link to a record that is not in the office. Steps saved
  before show as a numbered list.
- The app opens an SOP on its own page, edits it with a toolbar and a field that
  finds records to link, and exports it as a PDF.
- A crew assignment or work order can cite an SOP with `sop_id`, and links to it.
- Two playbooks, also served as prompts: `sop-from-description` writes an SOP
  from a steward's account, and `date-for-seasonal-task` chooses a date from past
  years and the GoodEarth plot.
