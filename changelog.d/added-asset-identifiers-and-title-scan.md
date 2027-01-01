- An asset keeps its identifiers, such as a VIN, hull number, tail number, or
  serial number. `save_asset` takes `identifiers`, a VIN must be well formed,
  and the asset form and the asset inventory report show them.
- `scan_asset_document` reads a title, registration, or bill of sale photo held
  in the Vault and proposes the asset, its identifiers, its owners, and its
  liens. It saves nothing. The operator adds an optional `llm_api_key` to turn
  it on.
- The Vault has a `title` document category, and an `asset-from-title` playbook
  covers the whole path from photo to folio.
- The asset inventory report names an asset's owners from its stakeholders.
