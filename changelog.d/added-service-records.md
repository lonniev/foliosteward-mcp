- Service records: `save_service_record`, `list_service_records`, and
  `delete_service_record` keep work done on a property or asset, with its date,
  vendor, job lines, billing status, odometer or hour reading, and invoice.
  `get_asset` and `get_property` return `last_service` and `latest_usage`.
- A `service-from-invoice` playbook teaches the calling agent to read a repair
  order or service invoice and record it. Also served as the
  `service_from_invoice` prompt.
- The Principal page counts a service record in "Last cared for".
