---
name: care-for-building-systems
description: Start looking after the machinery of a house - generator, heating and cooling, lift, solar and battery, well, septic, fuel tanks, network, security equipment - with a sample SOP for a generator test.
---

# Care for Building Systems

For a generator, boiler, heat pump, air conditioning, lift, solar array, battery, well pump, septic system, fuel tank, water treatment, irrigation controller, network, home theatre, or security equipment.

## Things a person can say

- "The generator starts itself on Mondays, but nobody checks that it did."
- "Here is a photo of the boiler plate. Add it."
- "When were the furnace filters last changed?"
- "The water softener runs out of salt and nobody notices."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is it, and what does it keep running?
- Where is it, and where is its shut-off?
- Who services it, and is there a contract?
- What happens to the house when it stops?

## What to save

- Each system is an asset at its property. Good names say what and where: "Main house generator".
- Its data plate gives the make, model, and `serial_number`. Put engine hours in a service record (`foliosteward_save_service_record`), as `usage_reading` with `usage_unit` "hours".
- Say where the shut-off is in the SOP, with a photo from the Vault.
- Papers worth asking for: manuals, warranties, service contracts, permits, and inspection certificates.
- People worth saving: heating engineer, generator company, electrician, lift inspector, well and septic companies, and network installer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Test the generator | a dry day, in daylight | `monthly` | `maintenance` |
| Change filters | as the maker says | `quarterly` | `maintenance` |
| Service the heating | before the cold | `annual` | `maintenance` |
| Service the cooling | before the heat | `annual` | `maintenance` |
| Test the well water | spring, through a laboratory | `annual` | `maintenance` |
| Inspect the lift | by the licensed inspector | `annual` | `vendor_protocol` |
| Restart the house after a power cut | when it happens | `on_demand` | `storm_readiness` |

## A sample SOP

Title "Test the generator", `cadence` `monthly`, `category` `maintenance`. The details are invented.

```markdown
Prove the generator will start and carry the house before we need it.

## Before you start
- Tell anyone in the house that the lights may blink.
- Have the log sheet and ear protection.

## Steps
1. Look around the unit. Clear leaves and snow from the vents and the exhaust.
2. Read the fuel level and write it down.
3. Check the oil with the engine stopped and cool.

> ⚠️ Exhaust gas kills. Run it outdoors only, with nearby windows shut.

4. Start the test the way the maker's manual says.
5. Let it run for the time the service company gave us. Listen for a change in sound.
6. Write down the hours, the voltage, and any warning light.
7. Return it to automatic, and check that the display says so.

## Finish
The unit is back in automatic. Any warning has gone to the service company.

## To confirm
- Should this test carry the house load, or run without it?
```

## Then do this

1. Call `foliosteward_list_family_offices` and keep the `office_id`. If there is no office yet, follow `onboard-estate` for its first part, then come back.
2. Call `foliosteward_list_assets` with it. If the thing is already there, keep its id and pass it as `asset_id`. Do not save a second.
3. Call `foliosteward_save_asset` with `office_id`, `name`, `tags`, `property_id` when it lives at a property on file, and `identifiers` as a list of `kind` and `value`. Save what the person said or a paper shows, and nothing else. Keep the `ref`.
4. Read the person three or four jobs from the table, and ask which they already do, who does them, and when. Call `foliosteward_list_sops` first, so that you do not repeat one.
5. Save each job they choose with `foliosteward_save_sop`: `office_id`, `subject_ref`, `title`, `category`, `cadence`, and `next_due` when they gave a date. Leave `body` out. The app shows it as not written yet.
6. Offer to write one now. Read them the sample, ask "What do you do differently?", and follow `sop-from-description` with their answer. A step goes under Steps only when they said it or agreed to it. Anything else from the sample goes under "To confirm", or is left out.
7. Next: `paper-into-vault` for papers, `assign-crew-work` to give someone a job, and `date-for-seasonal-task` for a job that waits on the weather.

## Take care

- Never write an alarm code, gate code, camera login, or network password anywhere in FolioSteward. Write who holds it.
- Gas, high voltage, refrigerant, and lift repairs belong to a licensed trade.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
