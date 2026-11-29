Feature: The Security tab runs security tools on a project and turns their findings into issues
  The Security tab of a project's page (#154, phase 1 of #153), between Quality and Reports: the security
  tools that fit the project (npm audit and OSV-Scanner for a package-lock.json, gitleaks for a git repository),
  each with its state, Run and "Run all", free and without AI. Their results are findings: the same
  vulnerability named by two tools is one finding, with its severity, the fixed version and the tools that found
  it; "Create issue" files it with the suggested fix, and findings one upgrade fixes share the issue; a risk can
  be accepted with a reason and a term. The tools of the later phases are listed as coming.
  The app runs in simulation: no tool is started, the recorded outputs of each one are read.

  @issue-154
  Scenario: The tools that fit the project are suggested, then Run all shows their findings
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the Security tab lists the tool "npm-audit" as "Never run"
    And the Security tab lists the tool "gitleaks" as "Never run"
    And the Security tab lists the tool "semgrep" as "soon"
    When I run all the security tools
    Then the Security tab shows 6 findings
    And the Security tab counts 1 critical, 3 high, 1 medium and 1 low
    And the Security tab's count on its tab is 6
    And the finding "minimist 1.2.5" was found by "npm audit · OSV-Scanner"
    And the finding "minimist 1.2.5" is fixed in "1.2.6"

  @issue-154
  Scenario: Create issue files one issue for the findings the same upgrade fixes
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I create an issue for the finding "lodash 4.17.20"
    Then 2 findings of "lodash 4.17.20" show the same issue

  @issue-154
  Scenario: An accepted risk leaves the open findings, with its reason and term
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I accept the risk of the finding "cookie 0.4.0" because "The cookie names are fixed in the code"
    Then the Security tab shows 5 findings
    When I show the Security findings in the state "accepted"
    Then the Security tab shows 1 findings
    And the finding "cookie 0.4.0" says its risk is accepted

  @issue-154
  Scenario: A tool that is not installed offers Install, and the others still run
    Given the app is open on a machine without the security tool "osv-scanner"
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the Security tab lists the tool "osv-scanner" as "Not installed"
    When I run all the security tools
    Then the Security tab shows 5 findings

  # #158: a finding of a public repository, or of one whose visibility cannot be read (the simulated workspace
  # has no platform to ask), is filed in the project's local backlog, never on the platform.
  @issue-158
  Scenario: Create issue on a repository whose visibility is unknown files a local issue and says why
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I create an issue for the finding "minimist 1.2.5"
    Then the finding "minimist 1.2.5" says it was filed as a local issue because the repository is public
    And the finding "minimist 1.2.5" does not link to an issue on the platform

  @issue-158
  Scenario: Create issue and prioritize on a public repository files a local issue on the roadmap
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I create and prioritize an issue for the finding "minimist 1.2.5"
    Then the finding "minimist 1.2.5" says it was filed as a local issue because the repository is public
    And the finding "minimist 1.2.5" shows its issue on a roadmap stage

  # #159: the findings are fixed on the Security workflow (security.yaml). "Create issue and prioritize" plans the
  # finding's group (the findings one upgrade fixes: the demo's two lodash 4.17.20 advisories) as one roadmap
  # item; "Fix all without a major upgrade" plans one item for every finding that needs no major upgrade: in the
  # demo minimist, axios and lodash, never cookie (0.4.0 → 0.7.0 is a major upgrade). The roadmap item names
  # the Security workflow and lists its findings.
  @issue-159
  Scenario: Create issue and prioritize plans the finding's group as one item on the Security workflow
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I create and prioritize an issue for the finding "lodash 4.17.20"
    Then 2 findings of "lodash 4.17.20" show the same issue
    When I open "Backlog" in the sidebar
    And I choose the project "billing-service" in the header
    And I open the Roadmap
    Then the roadmap has 1 item on the workflow "Security"
    And the roadmap item of the finding "lodash 4.17.20" is on the workflow "Security"
    And the roadmap item of the finding "lodash 4.17.20" lists 2 findings

  @issue-159
  Scenario: Fix all without a major upgrade plans one Security item with every finding that needs no major upgrade
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I fix all the findings without a major upgrade
    And I open "Backlog" in the sidebar
    And I choose the project "billing-service" in the header
    And I open the Roadmap
    Then the roadmap has 1 item on the workflow "Security"
    And the roadmap item of the finding "minimist 1.2.5" is on the workflow "Security"
    And the roadmap item of the finding "minimist 1.2.5" lists the findings "axios 0.21.1" and "lodash 4.17.20"
    And the roadmap item of the finding "minimist 1.2.5" does not list the finding "cookie 0.4.0"
