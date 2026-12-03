# QuadratField

QuadratField is an Expo mobile field notebook for stratified plant-cover surveys. The notebook runs offline and stores the field journal in SQLite. The built-in plan, coordinates, people and taxon names are synthetic training data.

## Launch

Use Node.js 22.13 or later with npm. From the repository root run:

```sh
npm ci
npm run typecheck
npm test
npm run bundle:android
npm start
```

Open the Metro project on an Android or iOS device with a client compatible with Expo SDK 54. If a matching Expo Go build is unavailable, install the native SDK and run `npx expo run:android` or `npx expo run:ios`. Dependency installation requires npm registry access or a prewarmed cache. Once installed, surveys and the training mode need no network access. The Android export is a bundle check. A native device or emulator is needed for SQLite, location, touch and share-sheet checks.

## Replay a visit

1. Open the **Origin** tab in a fresh install and tap **Load training visit**. Alder Hollow is marked, and the app adds seven raw observations across the opening and summer visits. Shale Shoulder remains unmarked. To start without fixtures, select a quadrat, choose a training or device fix and confirm it.
2. In **Sample**, choose Alder Hollow, Opening survey and E1. Mei's original and repeat and Jules's reading all appear. The visit counts E1 once. You can enter another reading by filling all species percentages and saving. Zero records a confirmed absence. Open Summer revisit to see its separate history.
3. In **Review**, E2 shows a moss disagreement. Choose Avery and observation-6, add a short reason and resolve the conflict. E2 now counts with 70% moss. E1 counts with 20% and I1 with 60%.
4. In **Archive**, the opening moss estimate is 44% before review and 54% after review. Save an archive, open it by ID and share its JSON if needed. Adding another E2 reading later reopens the old decision in the live view. The archived result stays available after that change and after closing the app.
5. Open **Tools → Replacements** and tap **Load rain-replacement demo (Q01-A)**. Two offline claims compete for the pre-listed edge backup EB1 (E1→EB1 by Mei and E2→EB1 by Jules), while I2→IB2 is proposed in the interior. The board shows the EB1 collision; Avery approves E1→EB1, the duplicate E2 claim is rejected and rerouted to EB2, and Rowan approves I2→IB2. The final moss estimate is 42% with all four slots effective; the old E1/E2/I2 readings and the new EB1/EB2/IB2 readings all remain in Evidence.

## Notebook tools

Open the **Tools** tab after loading the training visit or starting a notebook of your own.

- **Worklist** groups scheduled visits by day and shows missing origins, cells and reviews, plus replacement pending and collision counts. Choose a visit to open the next action; a live replacement collision routes to **Replacements** before ordinary review or sampling.
- **Replacements** is the rain/closure workflow: a batch status board for every visit with pending claims and backup collisions, a claim form that only offers pre-listed backups from the original cell's stratum, per-claim lead review (approve/reject with a note), collision callouts, and the original-versus-backup reading lists. It can share the replacement register as CSV and loads the scripted rain batch.
- **Layout** displays the local sample grid and cell status. Planned slots render at their final effective cell after an approved replacement; unused pre-listed backups appear as hollow ochre markers and can be selected for sampling. Select a point to open its observations, or choose missing or disputed cells to plan a walk. The internal GeoJSON share includes recorded coordinates and role/slot provenance when available.
- **Evidence** lets you search the journal by event and team member, including replacement requests and replacement reviews, and follow each reading (planned or backup cell) through reviews and archived reports. Share the selected raw evidence as CSV.
- **Calibration** compares field repeats using their original observations. Filter by species, stratum and observer relationship. Export individual pairs or the summary to inspect crew measurement agreement.
- **Campaign** groups existing coverage results and field effort across visits. Select live results or filed reports and share a CSV.
- **Directory** shows date-based crew qualifications and the original taxonomic codes used during the selected visit.
- **Checklist** highlights unresolved review, missing planned cells, replacement collisions/pending claims/empty approved slots and reports issued before new evidence arrived. Open the relevant field, review or replacements workspace directly.

## Survey rules

- A cell belongs to one quadrat and one stratum. During a visit, all observations at that cell belong to one effective sample unit. Every successful save still retains its own raw record.
- Qualify the observer and reviewer against the plan's visit date. Both taxonomy versions preserve their original codes and map them to stable taxon IDs. Species can overlap.
- Across different observers, a difference greater than 15 percentage points in any target species opens a conflict. Agreeing repeats use the first saved observation. A conflict requires a reviewer to select one original observation against the exact evidence seen at review time.
- Calculate each stratum mean over effective samples. Combine the nonempty strata using their configured weights, renormalized over the participating strata. Unobserved and unresolved cells are listed separately. Cells using zero readings contribute to the denominator.
- An archive holds the observed cell rows, review decisions, plan slice, origin, registers, roster and result from one revision. Results can be reproduced with the coverage calculation using its saved inputs. The app stores the result and the evidence in one event.
- Each planned cell is one estimation slot and the plan pre-lists backup cells per stratum. A replacement may only move a slot to a pre-listed backup in the same stratum; field members may append competing claims while offline. A backup can be granted to at most one original slot per visit: the approval gate rejects a second grant, and concurrent live claims on one backup form a deterministic collision (earliest journal order wins priority).
- Coverage and the map keep using the original planned cell until a replacement decision approves the claim. After approval the slot is estimated from the backup cell alone — even when both cells have readings, the old records remain queryable evidence but never add a second denominator sample. Rejected claims release their backup; the losing original stays on the field worklist until its slot is sampled or rerouted.
- Pending requests, collisions and approved-but-empty replacement slots surface immediately in the Replacements board, Worklist, schedule day totals and Checklist. Archives are immutable snapshots: a disputed or pending replacement never changes a filed report, and a new archive reproduces the final coverage from the saved replacement events and decisions.
- Production writes use a SQLite compare-and-append statement, preventing stale review, archive and replacement forms from writing after a new survey revision. The checks use an in-memory journal for domain paths and Node's SQLite for the production SQL and disk reopen.

The synthetic plan uses fixed origins, cells and visit dates. The application supports one local notebook per installation.

