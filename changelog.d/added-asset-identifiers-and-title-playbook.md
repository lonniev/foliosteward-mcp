- An asset keeps its identifiers, such as a VIN, hull number, tail number, or
  serial number. `save_asset` takes `identifiers`, refuses a VIN another asset
  in the office already holds, and warns when a VIN fails its check digit. The
  asset form and the asset inventory report show them.
- An `asset-from-title` playbook teaches the calling agent to read a title
  photo itself and save what it found. FolioSteward runs no AI of its own.
- The Vault has a `title` document category.
- The asset inventory report names an asset's owners from its stakeholders.
