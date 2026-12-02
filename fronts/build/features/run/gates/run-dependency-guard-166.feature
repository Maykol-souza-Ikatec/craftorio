@screen-run-gates
Feature: A run checks the dependencies its developer adds, and asks me before a new one comes in
  After the developer adds or changes a dependency, the run's "Dependency check" step looks at each new
  or changed package: OSV advisories (MAL-), npm's signatures, and a few signs of risk (published less
  than 30 days ago, very few weekly downloads, a name close to a popular package, a recent maintainer
  change). A new direct dependency stops the run at the "New dependency" gate: its card names the
  package, the developer's reason, the checks' results and their warnings, and I approve or refuse it.
  A version bump of a dependency the project already has, with clean checks, goes on with no gate.

  # What these scenarios stand on (#166):
  # - E2E hook the developer adds, read only when CRAFTORIO_SIMULATION_ONLY=1 (engine/simulation.js, next to
  #   e2eCiNoPr): CRAFTORIO_E2E_DEPENDENCY_CHANGES=<JSON array> is what the simulated developer's turn changed
  #   in the project's dependencies, and what the registry and OSV answer for each package, with no network:
  #   [{ name, version, from (null: a new package; a version: a bump of an existing one), direct, reason,
  #      registry: { publishedDaysAgo, weeklyDownloads, maintainerChangedDaysAgo (null: none),
  #                  signatures ('valid' | 'invalid'), advisories (OSV ids, e.g. ["MAL-2026-1"]),
  #                  installScript (null, or e.g. { postinstall: "node build.js" }) },
  #      alternatives: [names] }].
  #   The dependency_check step computes its warnings from these facts itself (the "name close to lodash"
  #   warning comes from its own list of popular packages, not from the hook).
  # - The "New dependency" gate (human_approval `dependency_gate`) is a gate card (data-testid run-gate,
  #   "step: dependency_gate") holding data-testid="dependency-gate"; inside it, one data-testid=
  #   "dependency-gate-package" per package (its name, version and the developer's reason), each with its
  #   warnings as data-testid="dependency-gate-warning". Its choices are "Approve" and "Refuse".
  # - A simulated run of Feature, "Validated" for "Validation", then reaches the "Developer check" gate.

  @issue-166
  Scenario: A new direct dependency with clean checks stops at the "New dependency" gate, and approving it lets the run go on
    Given the app is open where a simulated run's developer adds the new dependency "left-pad" "1.3.0" because "pads the columns of the health report"
    When I open the Start panel
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    Then the "New dependency" gate waits for my approval
    And the "New dependency" gate names the package "left-pad" with the reason "pads the columns of the health report"
    When I choose "Approve" on the gate card
    Then the gate card of the step "Developer check" waits for my approval

  @issue-166
  Scenario: A new dependency whose name is close to a popular package shows the warning on the gate card
    Given the app is open where a simulated run's developer adds the new dependency "lodahs" "4.17.21" because "merges the settings objects"
    When I open the Start panel
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    Then the "New dependency" gate waits for my approval
    And the "New dependency" gate warns "name close to lodash" for the package "lodahs"

  @issue-166
  Scenario: A version bump of a dependency the project already has goes on with no gate
    Given the app is open where a simulated run's developer bumps the dependency "left-pad" from "1.2.0" to "1.3.0"
    When I open the Start panel
    And I pick "Validated" for "Validation"
    And I start a simulated run with the task "Add a /health endpoint"
    Then the gate card of the step "Developer check" waits for my approval
    And the run did not stop at the "New dependency" gate
