- `save_service_record` no longer fails on the live database when it is given an
  invoice number. The check for a repeated number used a filter that only the
  test store allowed. Both stores now allow the same filters.
