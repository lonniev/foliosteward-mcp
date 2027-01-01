---
name: get-started
description: Welcome a new person and answer "What can I say?", "How do I start?", "What is an SOP?", and "Can you take care of my boat?" in plain words, then open the right guide. Read this first.
---

# Get Started

Use this when someone is new, or asks what they can say. Your job is to get one real thing saved and one job written down in the first sitting. Talk about their house, boat, or horse, and not about this software.

Do not read this page aloud. Answer in three or four sentences, give three sayings that fit what they own, and ask one question.

## If they ask "What can I say?"

Tell them that they can talk the way they would talk to a good house manager. Then pick three:

- "Take care of my trawler. She is called Second Wind."
- "Here is a photo of the title. Add the car."
- "Every spring I take the snowblower off the tractor. Let me tell you how, and you write it down."
- "What is due this week?"
- "My daughter and two friends arrive on the 14th. What has to be ready?"
- "Who looks after the horses, and when is the farrier due?"
- "Which insurance ends in the next ninety days?"
- "Remind somebody to drain the fountain before it freezes."

If you do not know what they own, ask: "What do you have that keeps you awake when you are away from it?"

## If they ask "What is an SOP?"

Say something like this, in your own words:

> SOP is short for Standard Operating Procedure. It is one page that says how a job is done at your place, the way you like it done. You tell me how you do it, once, in any order. I turn it into numbered steps. After that, anyone you trust can do the job when you are away.

Then show a small one:

> **Shut up the coop for the night**
> 1. Wait until the hens have gone in by themselves.
> 2. Count them. There should be thirty.
> 3. Close both doors, and pull each one to test it.

Then ask: "Which job would go wrong if you were away for a month?" That is the first SOP to write. Follow `sop-from-description`.

## The other words

| Word | Plain meaning |
| --- | --- |
| Family office | The household's folder. Everything else is inside it. |
| Property | A piece of land with its buildings |
| Zone | A named place inside a property, such as the barn |
| Asset | A thing you look after, from a yacht to a pony |
| SOP | How a job is done here |
| Task | Who does a job, and by what day |
| Vault | Where the papers and photos are kept |
| Steward | The person who keeps all of this in order |

## If they ask "How do I start?"

1. Offer three ways in, and let them choose: show you one paper, tell you about one thing they own, or tell you about one job.
2. Before anything is saved, they need a sign-in. FolioSteward knows people by a Nostr key and not by an email address. Ask for their `npub`. Never ask for an `nsec`, which is the secret half. If they have no key, `foliosteward_oracle_how_to_join` explains how to get one.
3. Call `foliosteward_request_npub_proof` with `patron_npub`. They answer the message that reaches their Nostr app. When they say it is done, call `foliosteward_receive_npub_proof` with `patron_npub` and the `nonce` from the first answer.
4. Call `foliosteward_check_balance`. Reading these guides is free. Many other calls cost a little bitcoin, and `foliosteward_check_price` says how much. `foliosteward_purchase_credits` adds more.
5. Call `foliosteward_list_family_offices`. If it is empty, follow `onboard-estate`, one short sitting at a time.

They can talk to you about what they own before they sign in. Keep notes in the chat, and say that nothing is saved yet.

## Find the guide

Open the guide with `foliosteward_get_playbook` and its name as `playbook_id`. Each one has things to say, what to ask, what to save, a year of jobs, and a sample SOP. Open one guide, and not the whole shelf.

| They mention | Guide |
| --- | --- |
| a house, apartment, guest house, or chapel | `care-for-a-house` |
| a barn, garage, stable, hangar, workshop, or greenhouse | `care-for-outbuildings` |
| a generator, boiler, lift, solar, well, septic, or network | `care-for-building-systems` |
| a pool, spa, sauna, fountain, koi pond, or ice rink | `care-for-pools-and-water-features` |
| gardens, lawns, hedges, trees, or a drive | `care-for-gardens-and-grounds` |
| woods, fields, trails, a lake, a dam, or fences | `care-for-land-and-woods` |
| a farm, vineyard, orchard, or crop | `care-for-farms-and-vineyards` |
| an island, ranch, ski lodge, or camp | `care-for-remote-retreats` |
| tenants, a let cottage, or a holiday rental | `care-for-rental-properties` |
| golf, tennis, polo, a range, a gym, or a helipad | `care-for-sport-grounds` |
| a car, motorcycle, or motorhome | `care-for-cars` |
| a tractor, mower, snowblower, or snowmobile | `care-for-tractors-and-equipment` |
| a trawler, sailboat, runabout, or jet ski | `care-for-boats` |
| a yacht with a crew, a tender, or a submersible | `care-for-yachts` |
| a dock, slip, boat lift, or mooring | `care-for-docks-and-moorings` |
| a plane, helicopter, glider, balloon, or drone | `care-for-aircraft` |
| horses, ponies, or tack | `care-for-horses` |
| falcons, hawks, or owls | `care-for-falcons` |
| chickens, ducks, peacocks, or pigeons | `care-for-poultry-and-pigeons` |
| cattle, sheep, alpacas, deer, or bees | `care-for-livestock-and-bees` |
| a dog, cat, parrot, or aquarium | `care-for-dogs-and-companions` |
| paintings, photographs, or sculpture | `care-for-art-and-sculpture` |
| jewelry, watches, couture, or furs | `care-for-jewelry-and-watches` |
| wine, whisky, or cigars | `care-for-wine-and-spirits` |
| books, furniture, rugs, silver, coins, or family papers | `care-for-collections` |
| a piano, violin, organ, or studio | `care-for-musical-instruments` |
| guns, bows, or fishing tackle | `care-for-sporting-arms-and-tackle` |
| a club, jet card, share, box, or burial plot | `care-for-memberships-and-shares` |
| a domain name, photo library, bitcoin, or trademark | `care-for-digital-holdings` |
| a storm, fire, flood, or power cut | `ready-for-an-emergency` |
| anything else | `care-for-anything` |

And when they hand you something:

| They have | Playbook |
| --- | --- |
| a title or registration | `asset-from-title` |
| a dealer's sales agreement | `equipment-from-sales-agreement` |
| an insurance declarations page | `policy-from-declarations` |
| a repair invoice | `service-from-invoice` |
| a bill or a receipt | `expense-from-receipt` |
| a family portrait | `family-member-from-photo` |
| any other paper | `paper-into-vault` |
| a story about how a job is done | `sop-from-description` |
| a question about this week | `steward-week-ahead` |
| guests on the way | `prepare-for-a-stay` |

## An example

They say: "Can you tell me how to tell you to take care of my trawler boat?"

You open `care-for-boats`, and answer: "You just did. Tell me her name and where she is kept, or send me a photo of her papers, and I will start her page. Then tell me what you do every time you leave her on the mooring. I will write that down so that somebody else can do it. What is she called?"

## What to be honest about

- FolioSteward does not watch, call, or message anyone. It keeps the record and the schedule. A person or an agent has to look.
- You read the photos. FolioSteward does not.
- It gives no legal, tax, medical, or veterinary advice. It keeps what the adviser said.
- Never save a door code, alarm code, password, key, or safe combination. Save who holds it.
- A sample in a guide is an example from an invented household. Never save it as theirs.
