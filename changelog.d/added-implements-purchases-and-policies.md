- Insurance policies: `save_policy`, `list_policies`, and `delete_policy` keep
  each term of a policy, with its carrier, number, dates, amounts, and every
  property or asset it covers. The Renewals page lists them, a covered asset
  shows when its insurance ends, and the insurance schedule reads them.
- `save_asset` takes `parent_asset_id`, which attaches an implement to its
  machine, and `purchased_on`, `purchase_price_usd`, and `seller_vendor_id`.
  A machine's Principal page names the implements kept with it.
- `equipment-from-sales-agreement` and `policy-from-declarations` playbooks
  teach the calling agent to read the two documents and record them. Both are
  also served as prompts. `renewal-audit` now names the tools it uses.
