# Save365

**Small savings. Big dreams.** — Save365 v1.2.0

Save365 is a standalone, mobile-friendly starting point for a yearly savings challenge. It uses HTML, CSS, and vanilla JavaScript only; there is no framework, backend, database, or money-transfer feature.

## Run the application

No package installation or build step is needed.

1. For the most reliable LocalStorage behavior, run `python -m http.server 8000` from this folder and visit `http://localhost:8000`. The browser app works without installing npm dependencies.
2. The static files can also be opened directly as `index.html`, but browser storage rules for `file://` URLs vary.
3. Use your browser's responsive design mode to check mobile sizes, including 320px wide.

## Project structure

- `index.html` — accessible page structure, SVG icon symbols, dashboard, transaction history, analytics, Smart Savings, and navigation.
- `css/style.css` — theme colors and tokens, desktop styles, cards, grid, history controls, dialogs, and shared components.
- `css/responsive.css` — tablet/mobile layouts, history page, safe-area spacing, bottom navigation, and reduced-motion behavior.
- `css/savings-grid.css` — responsive Amount/Date/Monthly controls, challenge-month summary, date tiles, and today's amount highlight.
- `css/analytics.css` — responsive analytics cards, charts, heatmap, comparison, and mobile monthly rows.
- `css/smart-savings.css` — responsive budget planner, insight cards, recommendation cards, and batch-review dialog.
- `css/achievements.css` — Home momentum summary, level and streak cards, weekly activity, monthly milestones, achievement filters, details, and non-blocking celebrations.
- `css/onboarding.css` — first-launch tour, interactive demo tiles, progress controls, and reduced-motion behavior.
- `css/mobile-home.css` — compact mobile Home actions, collapsible momentum, the Save heading, and save animations.
- `css/settings.css` — responsive Settings cards, profile avatar, animation preference, and profile/restore dialog styling.
- `js/calendar-utils.js` — validated, local-calendar-safe amount/date mapping, monthly challenge ranges and targets, and monthly progress calculations.
- `js/streaks.js` — daily and weekly streak calculations using actual savings dates, unique calendar days, and Monday-to-Sunday weeks.
- `js/levels.js` — annual-goal level thresholds and the amount/progress needed for the next level.
- `js/achievement-definitions.js` — the named achievement rules, categories, requirements, and progress calculations.
- `js/achievements.js` — year-scoped achievement evaluation, monthly/quarterly progress, and achievement metadata reconciliation.
- `js/achievements-ui.js` — Home and Achievements page rendering, filters, weekly activity, details, milestone suggestions, and celebrations.
- `js/savings-recommendations.js` — offline budget optimizer, deterministic strategy tie-breaks, unique recommendation combinations, and challenge-calendar insights.
- `js/app.js` — year-aware transaction state, single and atomic batch saves, batch undo, accessible dialogs, undo toasts, routed section navigation, theme and preference handling, and the shared app API.
- `js/settings.js` — live profile personalization, Settings controls, browser backup download, and validated restore confirmation.
- `js/onboarding.js` — versioned first-launch tour, name entry, tour replay, and demo-only tile state.
- `js/home-actions.js` — pending-amount suggestion and animations triggered after a successful savings write.
- `js/reminders.js` — reusable local-time reminder eligibility, in-app scheduling, and optional browser notification permission.
- `js/smart-savings.js` — budget input, strategy selection, challenge snapshot, recommendation rendering, and batch-review entry point.
- `js/history.js` — transaction summaries, actual-date month groups, searching, filtering, sorting, note/removal actions, and CSV export.
- `js/analytics-calculations.js` — reusable calculations for annual targets, monthly totals, cumulative series, date heatmaps, comparisons, forecasts, and insights.
- `js/analytics.js` — Analytics page rendering, heatmap interactions, Chart.js setup/updates, and responsive yearly comparison controls.
- `js/storage.js` — versioned LocalStorage service, transaction/preference/backup validation, safe writes, import replacement, and legacy-data migration.
- `js/vendor/chart.umd.min.js` — locally bundled Chart.js 4.5.1, so charts do not need a CDN or internet access.
- `js/vendor/chartjs-LICENSE.md` — MIT license for the bundled Chart.js library.
- `assets/icons/save365-mark.svg` — wallet-inspired Save365 mark used by the browser tab and brand.
- `assets/images/onboarding-characters.svg` — the lightweight original illustration used in the onboarding tour.
- `tests/calendar-utils.test.js` — built-in Node tests for leap-year rules, calendar mapping, monthly targets, and monthly progress.
- `tests/savings-recommendations.test.js` — built-in Node tests for budget optimization, deterministic strategies, checkpoint reconstruction, and challenge insights.
- `tests/streaks.test.js`, `tests/levels.test.js`, `tests/achievements.test.js`, and `tests/storage-achievements.test.js` — tests for date-based streak rules, level boundaries, achievement eligibility/history, and older LocalStorage records.
- `tests/storage-backup.test.js` and `tests/reminders.test.js` — tests for validated backup replacement, revision conflicts, preference persistence, and reminder eligibility.

## How it works

- The year selector starts on the current calendar year and offers the previous five years and next ten years. Changing the year updates the target, dashboard and complete grid without reloading.
- `isLeapYear()`, `getDaysInYear()`, and `calculateAnnualGoal()` use Gregorian leap-year rules and calculate the annual target as `n × (n + 1) / 2`. A normal year targets **₹66,795**; a leap year targets **₹67,161**.
- `formatRupees()` formats amounts using Indian currency conventions.
- `appState` stores the selected year, its number of amounts and goal, the active filter and search, and a `Map` of transaction arrays keyed by challenge year. Transactions remain the source of truth; LocalStorage keeps the records available after a reload.
- Each transaction is the source of truth for completed tiles and dashboard totals. A record includes a unique ID, amount, challenge year, local savings date, creation timestamp, and optional note.
- `getDashboardStats()` derives the saved total, completed count, remaining amount/count, and goal percentage from the selected year's transactions so dashboard values are not stored twice.
- Smart Savings derives its pending values from the same selected-year transactions. Its budget input and strategy are temporary UI choices; nothing is written until the user confirms a recommendation.
- The budget optimizer uses bounded 0/1 dynamic programming over pending challenge amounts. It first maximizes the amount used without exceeding the budget. Best Budget Match then prefers fewer records and stable ascending-order ties; Larger Amounts First maximizes the sum of squared challenge amounts, then prefers fewer records and stable descending-order ties; Complete More Amounts then maximizes the number of records. Identical combinations are shown once, with up to three distinct options.
- Recommendation reconstruction stores periodic compact state checkpoints rather than a full amount-by-budget table. This bounds memory while keeping each challenge amount unique in a suggested batch.
- Challenge insights use the selected challenge year's calendar mapping and completed amount values. Monthly summaries describe the values of tiles mapped to that month; they do not infer savings from actual transaction dates. Calendar pace is a reference, not a deadline or required daily amount.
- Reviewing a recommendation opens a custom batch dialog showing its total, distinct amounts, selected challenge year, actual recording date, and optional note. The year remains separate from the actual savings date.
- Batch confirmation validates every amount and the full total, then persists all new transaction records through one LocalStorage write. The dashboard and other views update only after that write succeeds.
- Batch Undo remains available in the success toast for eight seconds and removes only the transaction IDs created by that batch. The undo also persists as one write; a failed write leaves the previous records intact.
- `renderGrid()` creates one uniquely identified `₹1` to `₹365` tile per amount (or `₹366` for leap years). All, Pending, and Saved counts update with the year. Filters and partial numeric search work together; the search clear button resets the query.
- The challenge grid has Amount, Date, and Monthly views. Amount is the default; the selected view is saved in the existing preferences. Date labels and month ranges are calculated from the selected challenge year, not copied into transactions or LocalStorage.
- `getDateFromDayNumber()` and `getDayNumberFromDate()` convert between a challenge amount and its local calendar date. `getMonthlyChallengeAmounts()` returns the amount range for a month; `calculateMonthlyChallengeTarget()` sums that arithmetic sequence.
- Monthly View remembers its month for each challenge year during the current session. It initially selects today's month for the current year and January for another year. Its challenge target, completed value, remaining value, tile count, and two separate progress percentages are calculated from the selected year's transactions.
- Today's challenge highlight appears only when viewing the current calendar year. It is only a visual suggestion; past or future challenge amounts can still be saved at any time.
- Activating a pending tile opens a custom confirmation dialog. Only confirming creates a transaction. The confirmation shows today's savings date and selected challenge year, and supports an optional note.
- The confirmation and transaction details show the calculated challenge date as well as the actual recording date. A saved record's actual date remains the primary date in History and Analytics.
- Transaction details calculate the challenge day/date from the saved amount and challenge year; existing transaction records and dates need no migration.
- A completed tile opens its transaction details. Removing it asks for confirmation and only deletes the challenge record; it does not move real money.
- Success messages have an individual eight-second Undo action. Each Undo is tied to one transaction ID, so rapid entries cannot undo the wrong amount. Toasts are in-app only.
- Successful savings, Undo actions, and removals are written to LocalStorage before the in-memory state, dashboard, grid, or success toast changes. A failed write leaves the previous state in place.
- The `save365_app_data` record uses schema version 1 and stores transactions, selected year, theme, grid-view preference, a write revision, and update time. Older records without a grid-view preference safely default to Amount. Dashboard and monthly challenge totals are always recalculated from transactions, not stored separately.
- The History page reads transactions from the shared app state; it does not create another history collection. Its summary cards use the whole selected challenge year, while a separate line shows the total and count after filters.
- Month groups use each transaction's actual savings date, not its challenge year. Date filters use the device's local calendar and custom ranges include both endpoints.
- Search checks the amount, note, and formatted date. Search combines with date filters. Newest/oldest sorting stays grouped by month; amount sorting uses a flat list so its global order is accurate.
- The transaction actions menu opens the existing details and removal dialogs. Notes are edited as plain text, trimmed, limited to 200 characters, and saved through the existing storage service.
- CSV generation is separate from downloading. It includes a UTF-8 BOM, properly quoted cells, and a leading-apostrophe guard for spreadsheet formulas. The export scope can be all selected-year records or the currently filtered results; each follows the selected sort order.
- Startup validates saved data before rendering. Invalid or newer-version data is left untouched and puts storage in read-only mode so a later save cannot silently erase it. Readable, valid transactions may still be shown with a warning.
- Year and theme preferences are persisted. The year selector includes the required recent/future range and also includes a restored saved year if it falls outside that range.
- Changes from another tab are reloaded when their revision is newer. A revision check helps detect stale writes, but browser LocalStorage does not provide an atomic compare-and-swap operation; two nearly simultaneous writes can still race.
- `showView()` switches Home, History, Analytics, Smart Savings, and More in place. Navigation uses same-document URL fragments for Back/Forward support, restores each section's scroll position for the session, and keeps Smart Savings grouped under More in the primary navigation. A view-change event lets Analytics wait until the page is visible before measuring and creating charts.
- The v1.1 tour reuses the welcome dialog and name field. A separate `preferences.onboarding` version/completion flag is saved through the existing storage service; existing profiles receive the tour once without resetting transactions or profile details. Replay App Tour is available in Settings.
- The tour demo changes only its own button state and displayed total. It never calls transaction or storage APIs, so practice selections cannot affect actual savings.
- On mobile, the existing challenge-card DOM moves between Home and the Save section at the 760px breakpoint. This keeps one grid, one transaction state, and all current views, filters, confirmation, and Undo behavior. Desktop keeps the grid on Home; Start Saving scrolls there on desktop and opens the Save section on mobile. The Save heading also shows the live annual total so its post-save counter animation remains visible.
- The mobile Home prioritizes the greeting, saved total, annual goal, Start Saving, Smart Savings, compact statistics, and collapsible Your Momentum. Desktop retains its existing dashboard layout.
- Quick savings uses the existing Surprise Me strategy with pending amounts and the user's budget. The selected amount is only reviewed; the user must confirm before a transaction is saved. Coin and total animations listen for a successful persisted-save event and respect motion preferences.
- The theme button switches between light and dark colors and saves the preference for the next visit.
- Analytics reads copies of the shared transaction records through `Save365App`; it never creates another transaction list or stores derived totals.
- Analytics monthly totals continue to use each transaction's actual savings date. Challenge dates shown in Date and Monthly views do not shift actual-month activity.
- Analytics separates challenge-year savings from transactions whose actual savings dates fall outside that calendar year. All confirmed challenge savings count toward the goal; calendar charts use only dates inside the selected year.
- Monthly and cumulative charts use actual savings dates. The cumulative line compares actual totals with an evenly paced annual target. The Daily, Weekly, and Monthly controls change grouping without changing saved records.
- The heatmap creates one keyboard- and touch-accessible cell per calendar day. Same-day transactions are combined, and future dates use a dashed outline.
- Average per calendar day divides challenge savings by all 365/366 calendar days. Average per active day divides by unique dates with savings; these measures are intentionally labelled separately.
- Year comparisons use each challenge year's own leap-year target. Up to three saved years can be selected; labels distinguish past, current, and future calendar years.
- Forecasts are estimates only. The observed pace excludes transactions dated outside the selected calendar year, while all confirmed challenge savings count toward the remaining goal. The projected challenge total is capped at its annual target.
- Chart.js is stored locally under `js/vendor/`, and chart instances are updated rather than duplicated as app state or the theme changes. Charts are destroyed when the page is unloaded.
- Analytics summaries, heatmap data, comparisons, and forecasts are calculated at runtime and are not written into LocalStorage.
- The header bell opens reminder settings. Browser notifications are optional; reliable OS notifications are not provided by the web app.

## Step 8: Streaks, levels, and achievements

The Achievements page is opened from **More**. Desktop navigation remains unchanged; mobile navigation adds a Save shortcut, while Home keeps a compact momentum card. Both views read the same selected-year transactions as the dashboard; no second savings ledger is created.

### A. Actual dates and challenge years

- A transaction's `challengeYear` decides which challenge owns it. Its `savingsDate` is the actual local date on which the user recorded savings. The challenge calendar mapping is not used to calculate streaks.
- `Save365AchievementEngine.createSnapshot()` filters transactions by `challengeYear` first. The same amount or date in another challenge year cannot affect the selected year's streaks, levels, or achievements.
- `Save365Streaks.getDayNumber()` converts a validated local date key into a UTC day number. Adding one day to that number avoids daylight-saving and 23/25-hour clock changes.
- Multiple transactions on the same local date count as one active day. Future-dated records are ignored for streak calculations.
- A selected past challenge is labelled **Historical**. It still shows its record and actual-date activity, but the interface does not present it as an active challenge streak.

### B. Daily streaks

- `calculateDailyStreaks()` counts consecutive actual savings dates through today. A save today anchors the run on today; otherwise a save yesterday keeps it active until today ends.
- A gap before yesterday gives a current streak of zero. The longest streak is calculated separately across the selected challenge year's non-future savings dates.
- The result also includes the most recent date, the historic best, days needed to match it, and whether the active run is a new personal best. The Home and Achievements views display these values.

### C. Weekly streaks and activity

- `calculateWeeklyStreaks()` groups dates into Monday–Sunday weeks, including weeks that cross December and January.
- A week qualifies if it has one or more savings dates. If the current week is still empty but the previous week qualified, the previous run stays active until the current week ends.
- The seven-button activity strip shows the current local Monday–Sunday week. It combines same-day totals, outlines today, and only includes records for the selected challenge year. At narrow widths the strip scrolls within its own card; it does not widen the page.

### D. Comeback and calendar milestones

- **Comeback Saver** unlocks when two savings dates are at least eight calendar days apart. That leaves seven complete calendar days without a savings record between them.
- `getMonthProgress()` and `getQuarterProgress()` use `Save365CalendarUtils.getMonthlyChallengeAmounts()`. These milestones therefore follow the challenge year's calendar mapping (including leap February), not the actual date a transaction was recorded.
- The monthly overview shows each month’s completed unique challenge amounts. Month Master requires one complete month; Quarter Conqueror requires all amounts in one three-month quarter.

### E. Savings levels

- `Save365Levels.LEVELS` defines eight levels: Beginner (0%), Starter (5%), Steady Saver (10%), Committed Saver (20%), Goal Builder (35%), Halfway Hero (50%), Goal Chaser (75%), and Save365 Champion (100%).
- `getLevelProgress()` compares the saved total against the selected year's actual annual goal. The next level's rupee boundary uses `Math.ceil(goal × percent / 100)`, so the displayed rupee amount and level change agree.
- Levels are calculated from transactions and are not stored separately. The progress bar shows progress within the current level, not a daily quota. A level-up celebration appears after a successful transaction.

### F. Achievement rules

- `achievement-definitions.js` contains 27 rule-based achievements across Savings, Annual goal, Consistency, Challenge, and Smart Savings categories.
- The rules cover saved-total thresholds, 5/10/25/50/75/100% of the annual goal, daily and weekly streaks, comeback activity, completed amount counts, the largest tile, full months/quarters, the full-year challenge, and a confirmed Smart Savings batch.
- `evaluateAchievements()` recalculates both eligibility and progress from the selected year's transactions. Removing a savings record can lock an achievement again without deleting its past unlock metadata.
- The page supports All/Unlocked/Locked filters, category filters, three sort options, progress bars, a three-item “Coming into view” section, and a recently-unlocked list. Selecting a card opens an accessible details dialog.

### G. Stored unlock history

- `storage.js` still uses schema version 1. The optional `achievementMetadata` array and transaction `source: "smart-batch"` field are normalized when present; old valid records without either remain readable and writable.
- A newly observed unlock stores its challenge year, achievement ID, first-observed timestamp, and whether its celebration was acknowledged. Existing records that already qualify are seeded with no invented date and an acknowledged status.
- The transaction list remains the source of truth for current eligibility. Metadata preserves only unlock history and celebration state, and is saved through the existing validated single-write storage path.
- `seedExistingAchievementMetadata()` handles existing users. `reconcileTransactions()` compares eligibility before and after each transaction write. `acknowledgeCelebrations()` prevents an already-seen celebration from repeating.

### H. Celebrations and user control

- New achievements and level changes are combined into one lightweight, non-modal celebration panel. It does not lock page scrolling or prevent the user from navigating or using the existing Undo toast.
- Completing every amount shows a challenge-completion summary with amount count, total saved, goal percentage, active days, longest daily/weekly streaks, level, completion date, and View Analytics/View Achievements/Close controls.
- If an Undo makes a just-shown completion panel no longer true, the panel closes and its displayed celebration is acknowledged. It never keeps showing an outdated “challenge complete” message.
- Celebration and progress copy is encouraging but optional; no achievement asks the user to save on a particular date or to exceed their budget.

### I. Run and verify Step 8

Run the app with `python -m http.server 8000`, then open `http://localhost:8000`. Run the full focused suite with:

```powershell
node --test tests\calendar-utils.test.js tests\savings-recommendations.test.js tests\streaks.test.js tests\levels.test.js tests\achievements.test.js tests\storage-achievements.test.js
```

In a browser, check streaks with records on today and the previous days, then switch challenge years and confirm they remain separate. Verify that multiple records on one date count as one streak day, a future date does not extend a streak, and a week with no save retains the previous weekly run only until that week ends. Visit More → Achievements to test the category/status filters, sorting, details dialog, monthly bars, and weekly day selection.

Finally, check 320px, 360px, 390px, tablet, and desktop widths in light and dark themes. Confirm there is no page-level horizontal overflow, the seven-day activity strip scrolls within its card on narrow screens, its controls remain at least 44px tall, and the bottom navigation stays usable. Automated browser checks were run for navigation, year changes, rendering, dialogs/focus, test saves/Undo, and completion celebrations; physical Android/Capacitor testing remains for a later step.

## Testing checklist

- Run the full focused suite with the command in “Run and verify Step 8” above.
- In the browser console, check `Save365CalendarUtils.getDateFromDayNumber(2027, 253)` (September 10), `Save365CalendarUtils.getDateFromDayNumber(2028, 253)` (September 9), and the leap-day mapping for 2028.
- Switch between Amount, Date, and Monthly views; confirm the selected view survives a refresh, while the selected month is remembered only for the current session.
- Check September 2027: amounts 244–273, target ₹7,755, and (with ₹251 and ₹253 saved) completed value ₹504, remaining value ₹7,251, 2 of 30 tiles, 6.50% financial progress, and 6.67% tile progress.
- Change between January and December in Monthly View; previous/next buttons should be disabled at the year boundaries and must not change the challenge year.
- Search Date/Monthly views for an amount (`253`), short date (`10 Sep`), and full date (`September 10`). Combine those searches with All, Pending, and Saved.
- Save a future or past challenge amount from any view. Confirm its challenge date appears in the grid and dialog while History and Analytics retain the actual recording date.
- Verify today's highlight only appears for the current challenge year and remains visible on a completed tile without replacing its saved styling.
- Refresh with an invalid stored `gridView`; the app should open in Amount View without marking otherwise-valid saved records as corrupt.
- Check the savings grid at 320px, 360px, 390px, 768px, and desktop widths in both themes; confirm no page-level horizontal overflow and usable month controls.
- Change between a normal year and a leap year; confirm 365/366 unique tiles and targets of ₹66,795/₹67,161.
- Try years 2000 and 2100 with the calendar helper functions to check century leap-year rules.
- Save an amount, add an optional note, and confirm the tile, amount totals, goal percentage, and filter counts update.
- Use Undo from a success toast and confirm only that transaction is removed. Try saving multiple amounts quickly and use each toast's Undo separately.
- Open More, select Smart Savings, enter a budget, and switch between Best Budget Match, Larger Amounts First, and Complete More Amounts. Confirm every option is within budget, uses only pending amounts, and duplicate combinations are hidden.
- Try a blank budget, zero, a decimal, and non-digit input; only a positive whole-number budget should produce recommendations. Try a budget larger than the pending challenge value and confirm the displayed unallocated amount is accurate.
- Review a recommendation and cancel it with Cancel, Escape, and the backdrop. Confirm focus returns to its review button and page scrolling is restored.
- Confirm a recommendation with a note. Verify all amounts are saved on one actual date, each record has a unique ID and the selected challenge year, totals and counts update immediately, and one success toast includes Undo.
- Save two batches quickly and use each Undo separately. Confirm Undo removes only the records from its own batch.
- In an isolated browser profile, make `Storage.prototype.setItem` throw `QuotaExceededError` during batch confirmation. Verify that no part of the batch is recorded, the stored value is unchanged, and the dialog remains available to retry or cancel.
- Save a batch in a leap year that includes ₹366. Switch to a normal year and confirm it has 365 tiles and no saved records from the leap year; switch back and confirm that year's records are restored.
- Confirm Smart Savings insights use the selected challenge calendar and amount values, while transaction History and Analytics continue to use actual savings dates.
- Navigate between all sections using the sidebar and bottom navigation. Use browser Back/Forward and confirm Smart Savings remains grouped under More and each page restores its session scroll position.
- Check Smart Savings, its review dialog, the success toast, and the bottom navigation at 320px, 360px, 390px, 768px, and desktop width. Confirm interactive controls are at least 44px tall, the toast clears the bottom bar, and there is no horizontal page overflow.
- Enable reduced motion and navigate between sections; confirm transitions are minimized and Analytics charts are reused rather than duplicated.
- Open a saved tile, review its date/year/note, then remove it and confirm the warning before the tile returns to Pending.
- Switch years after saving; verify records are separate and return when switching back. Try amount 366 in a leap year and a normal year.
- Use the filters and numeric search together; confirm Saved shows an empty state before any entries, partial matches work, and clear search restores results.
- Navigate through all four sections and return Home without a page reload.
- Toggle the theme and press the notification bell; it should open the daily reminder controls in Settings.
- Press Escape and Cancel in dialogs; confirm focus returns to the triggering tile and the page can scroll again.
- Resize to mobile and narrow screens; confirm dialogs, toast Undo actions, and the bottom bar remain usable without horizontal scrolling.
- Save an amount, reload, and confirm the tile and total are restored. Save another amount, Undo it, reload, and confirm it remains removed.
- Save amounts in multiple challenge years, including ₹366 in a leap year; reload and check each year's independent totals.
- Change the theme and selected year, reload, and confirm both preferences are restored.
- On a fresh browser profile, complete or skip the seven-scene tour; reload and confirm it does not reappear. Replay it in Settings and confirm the existing profile name remains filled in.
- Edit the profile name using Latin and Unicode names; verify whitespace is normalized, initials and Home greeting update, and existing savings remain unchanged.
- In Settings, test Light, Dark, and System themes; all three grid views; and the decorative-animation switch. Reload and verify each preference persists.
- Enable a reminder for a time shortly ahead, keep the page open, and verify one in-app reminder appears after the selected time. Confirm a save for today or a completed challenge suppresses it. Use Test reminder to check the in-app message and optional browser permission flow.
- Export a JSON backup. Import an invalid or incompatible JSON file and confirm existing data remains unchanged. Import a valid backup, review its year/transaction summary, then restore and verify profile, settings, achievement metadata, and transactions are replaced together.
- In an isolated browser profile, replace the storage value with invalid JSON or a record containing ₹366 in a normal year. Confirm a warning appears and the original value is not overwritten.
- In an isolated browser profile, make `Storage.prototype.setItem` throw a `QuotaExceededError`. Confirm no success toast or state change occurs and the original value remains unchanged.
- Open two same-origin tabs and verify a newer valid revision updates the other tab. Simultaneous writes can still race because LocalStorage has no atomic compare-and-swap.
- Save ₹251, ₹100, and ₹50 in one challenge year. In History, verify ₹401 total, 3 transactions, ₹251 highest, ₹133.67 average, and the correct actual-month total.
- Search by amount, note, and date. Combine search with each date filter, test an inclusive custom range and a reversed range, then use Clear filters.
- Try Newest, Oldest, Highest, and Lowest sorting. Verify amount sorting is globally ordered and chronological results remain grouped by month.
- Edit a note containing commas, quotes, or a newline. Refresh and verify it remains readable as plain text.
- Export All transactions and Filtered results. Confirm the filename, CSV headers, UTF-8 content, correct row count, escaped note text, and that formula-like notes are prefixed safely.
- Remove a transaction from History and verify the History summaries and Home dashboard update; refresh and ensure the removed amount is pending.
- Test the empty-history message and Start saving button. Switch challenge years and verify each year shows only its own records.
- Test the History page at 320px, in light and dark themes, and with keyboard navigation through transaction action menus and dialogs.
- Save transactions on different dates, then confirm the monthly bar totals, cumulative values, goal percentage, daily heatmap, and month breakdown use actual savings dates.
- Add two challenge transactions on the same date and confirm the heatmap combines their amount and count. Use keyboard arrows and touch/click to inspect dates.
- Switch between normal and leap challenge years. Confirm the heatmap has 365/366 cells and February 29 appears only for leap years.
- Save amounts in at least two challenge years. Select up to three in Yearly comparison and confirm the right annual goal is used for leap years.
- Check forecast behavior for the current year, a past year, and a future year. On December 31, verify there are zero remaining days and no division-by-zero result.
- Change the theme while Analytics is open, navigate away and back, and confirm the charts recolor without creating duplicate instances.
- Test Analytics at 320px, 360px, 390px, 768px, and desktop width. Confirm only the heatmap itself scrolls horizontally when needed.
- Block external web requests and reload. Confirm Chart.js still loads from `js/vendor/chart.umd.min.js`.

## Persistence notes

LocalStorage is browser-local and can be cleared by the user or browser. It is not guaranteed permanent storage on Android. The storage service is isolated from the UI so it can later be replaced with Capacitor Preferences or SQLite. Save365 has no bank information, cloud sync, authentication, or reset-all-data feature.

## Android app (Capacitor)

The Android project wraps the same offline HTML, CSS, and JavaScript app. The selective build copies only `index.html`, `assets/`, `css/`, and `js/` into the generated `www/` directory, then bundles the native plugin bridge locally. It does not copy `Desktop/`, tests, source backups, or `node_modules/`.

### Build a debug APK on Windows

Use Node.js 24 or newer, Java 21, Android Studio, and the Android SDK. On this Windows setup, the SDK is installed under `%LOCALAPPDATA%\Android\Sdk`. From the Save365 project folder in PowerShell:

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
npm.cmd ci
npm.cmd run android:debug
```

`android:debug` builds the offline web assets, synchronizes Capacitor, and runs the Android debug build. The APK is created at `android\app\build\outputs\apk\debug\app-debug.apk`. After changing web code, run `npm.cmd run android:debug` again. To install on a connected test device, run:

```powershell
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
```

`npm.cmd run build` prepares web assets alone. `npx.cmd cap sync android` synchronizes them and the native plugins. To build directly with Gradle after syncing:

```powershell
Set-Location android
.\gradlew.bat assembleDebug
Set-Location ..
```

The Android launcher icons and splash-screen variants were generated from `resources/logo.svg` and are stored in `android\app\src\main\res\`.

### Android behavior and data

- **Reminders:** Android uses the official Capacitor Local Notifications plugin, a stable notification ID, the saved local reminder time, and Android 13+ notification permission checks. Disabling reminders cancels the scheduled notification. A save for today shifts the repeating schedule to tomorrow; completing the selected year's challenge cancels it. Exact alarms are deliberately not requested: Android may deliver inexact repeating reminders late during Doze or battery optimization. Reliable timing is not guaranteed.
- **Back and status bars:** The native Back button closes an open dialog or reminder panel first, then follows the app's internal history; it exits only from Home. Status-bar icon contrast follows the active theme. Existing CSS uses Android safe-area insets for the header, page content, and bottom navigation.
- **Export and restore:** JSON backups and CSV transaction exports use Android's native share sheet and temporary app-cache files. Restore still validates the selected JSON file and asks for confirmation before replacing data. No broad storage permission is requested.
- **Storage:** The current synchronous LocalStorage service is retained to avoid risking transactions with an asynchronous storage migration. Android WebView data persists across normal closes and app updates, but uninstalling or clearing app data removes it. Browser storage and Android app storage have separate origins; to move existing browser records, export a JSON backup in the browser, then restore that file in the Android app.
- **Offline use:** All app code and Chart.js are bundled locally. Capacitor is not configured with a development-server URL. Notifications are device-managed; web reminders remain an in-app/browser fallback and only run reliably while the page is open.

### Android verification still required

The debug APK build verifies compilation, not device behavior. On a physical Android device, check fresh-install permission prompts and denial, daily scheduling and cancellation, saving today and completing a challenge, tapping a notification, app Back behavior, JSON/CSV sharing, restore from the file picker, keyboard/dialog sizing, light/dark system bars, safe areas, data after restart/update, and offline launch. Android OEM battery policies can delay reminders even when permissions are granted.

## Settings, profile, and backup

- **Personal profile:** On a fresh installation, the welcome dialog accepts a name or Skip. The profile is saved with the existing preferences; the header avatar uses initials and Home shows a time-of-day greeting. Names are trimmed, whitespace-normalized, limited to 80 Unicode code points, and displayed with `textContent`.
- **Appearance:** Settings persist Light, Dark, or System theme, the default Amount/Date/Monthly grid, and the decorative-animation preference. Changes apply immediately. System theme follows the device color scheme; the header theme button continues to toggle light and dark.
- **Daily reminders:** The header bell toggles the non-modal reminder settings panel without changing the current page; clicking outside or pressing Escape closes it. The selected local time and enabled state are stored in preferences. While the app is open, a reusable 30-second scheduler checks for the reminder and records the local reminder date to prevent duplicates. It skips days with an actual savings record and completed challenge years. Test reminder shows an in-app message and requests browser notification permission when supported. Browser timers are not reliable in the background or when the app is closed.
- **Backup:** `Save365Storage.createBackup()` builds a separate versioned JSON envelope containing all transactions, preferences/profile, achievement metadata, and a creation timestamp. The Settings page handles the browser download separately. Import files are limited to 10 MB, parsed and validated before the confirmation dialog, and rejected without changing stored data if malformed or incompatible. Restore replaces current data only after confirmation, checks the storage revision, and offers a checked-by-default option to download the current backup first.
- **About:** Settings shows Save365 1.2.0, developer Kunal Raj, the tagline, the challenge description, and a clear statement that the app records savings manually and does not hold or move money.

Important additions:

- `js/settings.js` owns Settings controls, profile name normalization/initials/greeting (`normalizeName`, `getInitials`, `getGreeting`), JSON generation/download, and restore confirmation. `js/onboarding.js` owns the tour and its separate completion flag.
- `js/reminders.js` contains reusable reminder eligibility and scheduler functions (`shouldSendReminder`, `createScheduler`) and the optional browser permission/test flow.
- `js/storage.js` validates the additional preferences and exposes `createBackup`, `validateBackup`, and revision-checked `replaceApplicationData`.
- `js/app.js` keeps the expanded preferences in the shared application data path and exposes preference/backup APIs to the Settings UI.
- `css/settings.css` styles Settings, the profile control, responsive layouts, and the animation-off preference. `index.html` supplies the Settings page and accessible dialogs.

Run the complete built-in test suite from the project directory:

```powershell
node --test tests\calendar-utils.test.js tests\savings-recommendations.test.js tests\streaks.test.js tests\levels.test.js tests\achievements.test.js tests\storage-achievements.test.js tests\storage-backup.test.js tests\reminders.test.js
```

The bundled Chart.js file and all current app assets use local relative paths. The site does not load application dependencies from a CDN. A Capacitor Android project and debug build are prepared, but physical-device validation listed above is still required before release.

## Save365 tour and mobile saving

- New installs and existing v1.0 users without onboarding version 1 see the seven-scene tour once. Finishing or skipping it stores only the onboarding preference and optional profile name through the existing preference API; it does not replace or reset financial data.
- **Replay App Tour** in Settings opens the same tour and pre-fills the saved name. Demo tile selections are kept in the tour UI only and are not transactions.
- On mobile, Start Saving opens the dedicated Save view with the original shared challenge grid. Its year, Amount/Date/Monthly views, search, filters, confirmation, saved tiles, and Undo use the same application state. On desktop, Start Saving returns to Home and scrolls to the existing grid.
- Smart Savings and the existing Surprise Me feature remain available. The Quick suggestion uses a user-entered budget and pending amounts only; the savings confirmation still requires the user's action.
- v1.2.0 keeps application ID `com.kunalraj.save365` and raises Android `versionCode` to `3` for an update. Financial storage schema and Android signing configuration are unchanged.

To rebuild the Android debug APK from PowerShell in the project folder:

```powershell
npm ci
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

Or use `npm run android:debug` to build web assets, sync Capacitor, and assemble in one command. The APK is written to `android\app\build\outputs\apk\debug\app-debug.apk`. Keep the same signing configuration as the installed v1.0 app for an in-place update. Device-level validation of onboarding, safe areas, navigation/Back behavior, reminders, exports, offline use, and update-data preservation is still required; an APK compile alone does not verify Android runtime behavior.
