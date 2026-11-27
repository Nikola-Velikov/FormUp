# Daily planning architecture

The daily plan is a versioned materialized view for one user and one local calendar date.

1. Load profile, preferences, active nutrition/workout plans, recent actual meals, completed workouts, and recovery check-ins.
2. Build a compact source snapshot and SHA-256 fingerprint at the user's `dataRevision`.
3. Calculate conservative nutrition targets deterministically.
4. Select the matching weekday from the active workout plan.
5. Optionally request schema-constrained Bulgarian suggestions from Gemini.
6. Re-read `dataRevision`; mark the analysis `STALE` if inputs changed.
7. Store a new immutable version and deactivate the previous active version.

`planningStatus` communicates preliminary/updated/insufficient-data state. `processingStatus` is separate so the last valid plan can remain visible while a refresh runs or fails. Refreshes have a cooldown.

Dashboard semantics:

- Historical: actual records; no future suggestions presented as history.
- Today: actual records and the current plan remain separate.
- Future: plan only, with an explicit notice that suggestions are not diary entries.

Significant workload/target changes belong in `PlanAdjustment` with a pending state; acceptance or rejection is auditable and increments the user data revision. The former standalone Adaptive Engine page is intentionally not restored.
