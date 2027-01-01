- A `vehicle-valuation` playbook teaches the calling agent to look up what a
  vehicle is worth from its VIN, mileage, and condition, and to record it. Also
  served as the `vehicle_valuation` prompt.
- `record_valuation` takes the `market_estimate` kind, the condition, the
  odometer or hour reading, and a low and high value. `list_valuations` returns
  them with each valuation's source and date.
