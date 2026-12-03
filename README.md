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

## Notebook tools

Open the **Tools** tab after loading the training visit or starting a notebook of your own.

- **Worklist** groups scheduled visits by day and shows missing origins, cells and reviews. Choose a visit to open the next action.
- **Layout** displays the local sample grid and cell status. Select a point to open its observations, or choose missing or disputed cells to plan a walk. The internal GeoJSON share includes recorded coordinates when available.
- **Evidence** lets you search the journal by event and team member, and follow each reading through reviews and archived reports. Share the selected raw evidence as CSV.
- **Calibration** compares field repeats using their original observations. Filter by species, stratum and observer relationship. Export individual pairs or the summary to inspect crew measurement agreement.
- **Campaign** groups existing coverage results and field effort across visits. Select live results or filed reports and share a CSV.
- **Directory** shows date-based crew qualifications and the original taxonomic codes used during the selected visit.
- **Checklist** highlights unresolved review, missing planned cells and reports issued before new evidence arrived. Open the relevant field or archive workspace directly.

## Survey rules

- A cell belongs to one quadrat and one stratum. During a visit, all observations at that cell belong to one effective sample unit. Every successful save still retains its own raw record.
- Qualify the observer and reviewer against the plan's visit date. Both taxonomy versions preserve their original codes and map them to stable taxon IDs. Species can overlap.
- Across different observers, a difference greater than 15 percentage points in any target species opens a conflict. Agreeing repeats use the first saved observation. A conflict requires a reviewer to select one original observation against the exact evidence seen at review time.
- Calculate each stratum mean over effective samples. Combine the nonempty strata using their configured weights, renormalized over the participating strata. Unobserved and unresolved cells are listed separately. Cells using zero readings contribute to the denominator.
- An archive holds the observed cell rows, review decisions, plan slice, origin, registers, roster and result from one revision. Results can be reproduced with the coverage calculation using its saved inputs. The app stores the result and the evidence in one event.
- Production writes use a SQLite compare-and-append statement, preventing stale review and archive forms from writing after a new survey revision. The checks use an in-memory journal for domain paths and Node's SQLite for the production SQL and disk reopen.

The synthetic plan uses fixed origins, cells and visit dates. The application supports one local notebook per installation.

