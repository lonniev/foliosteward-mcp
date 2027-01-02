- The Steward Assets page flags a property as "Not on the map" only when its
  record has no location. The list leaves the location out, and the page read
  that gap as "Not located" for every property. `list_properties` rows now say
  `located`.
- The Assets page no longer flags a property without a GoodEarth plot. A plot is
  optional, and the list never said whether one was linked.
- The Place column writes a town from the public record in ordinary capitals.
