@screen-security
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
    And the Security tab lists the tool "scorecard" as "soon"
    When I run all the security tools
    Then the Security tab shows 7 findings
    And the Security tab counts 1 critical, 3 high, 2 medium and 1 low
    And the Security tab's count on its tab is 7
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
    Then the Security tab shows 6 findings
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
    Then the Security tab shows 6 findings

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
    And prioritizing uses the quick rule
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
  # item. The roadmap item names the Security workflow and lists its findings. (#170 removed "Fix all without a
  # major upgrade": the suggested packages below replace it.)
  @issue-159
  Scenario: Create issue and prioritize plans the finding's group as one item on the Security workflow
    Given the app is open
    And prioritizing uses the quick rule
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
    And the roadmap item of the finding "lodash 4.17.20" lists 1 finding line
    And the roadmap item of the finding "lodash 4.17.20" lists the findings "lodash 4.17.20 ×2" and "lodash 4.17.20"

  # #170: above the findings the tab suggests packages of findings by rule. In the demo (no GitHub repository, so
  # no platform alerts) Run all finds 7: minimist 1.2.5, axios 0.21.1 and lodash 4.17.20 (two advisories) fixed
  # without a major upgrade, found by npm audit and OSV-Scanner; cookie 0.4.0, only OSV-Scanner, whose fix 0.7.0 is
  # a major upgrade; a gitleaks secret in config/payments.js; and (#155) a Semgrep code finding in src/billing.js.
  # So four packages: the non-major npm upgrades together ("3 npm packages · 4 findings"), cookie's major upgrade
  # alone, the secret alone and the code finding alone.
  @issue-170
  Scenario: The Security tab suggests packages of findings above the findings, with their count and tools
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    Then the Security tab suggests 4 packages above the findings
    And the package of the finding "minimist 1.2.5" says "3 npm packages · 4 findings"
    And the package of the finding "minimist 1.2.5" holds the findings "axios 0.21.1" and "lodash 4.17.20"
    And the package of the finding "minimist 1.2.5" was found by "npm audit · OSV-Scanner"
    And the package of the finding "cookie 0.4.0" holds 1 finding found by "OSV-Scanner"
    And the package of the finding "config/payments.js" holds 1 finding found by "gitleaks"
    And the Security tab does not offer "Fix all without a major upgrade"

  # #170: "Create issue and prioritize the package" files one issue for all the package's findings and plans one
  # item on the Security workflow; each finding of the package shows that issue and its roadmap stage.
  @issue-170
  Scenario: Create issue and prioritize the package files one issue and plans one Security item for its findings
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I create the issue and prioritize the package of the finding "minimist 1.2.5"
    Then the findings "minimist 1.2.5", "axios 0.21.1" and "lodash 4.17.20" show the same issue on a roadmap stage
    And the finding "cookie 0.4.0" has no issue
    When I open "Backlog" in the sidebar
    And I choose the project "billing-service" in the header
    And I open the Roadmap
    Then the roadmap has 1 item on the workflow "Security"
    And the roadmap item of the finding "minimist 1.2.5" lists 3 finding lines

  # #170: a finding unselected from a package stays out of its issue and of its roadmap item; a package can also be
  # made by hand by selecting findings in the list.
  @issue-170
  Scenario: A finding unselected from a package stays out of its issue, and a package can be made by hand
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I unselect the finding "axios 0.21.1" from the package of the finding "minimist 1.2.5"
    Then the package of the finding "minimist 1.2.5" says "2 npm packages · 3 findings"
    When I create the issue and prioritize the package of the finding "minimist 1.2.5"
    Then the findings "minimist 1.2.5" and "lodash 4.17.20" show the same issue on a roadmap stage
    And the finding "axios 0.21.1" has no issue
    When I make a package of the findings "axios 0.21.1" and "cookie 0.4.0" selected in the list
    Then the package of the finding "axios 0.21.1" holds the findings "axios 0.21.1" and "cookie 0.4.0"
    When I open "Backlog" in the sidebar
    And I choose the project "billing-service" in the header
    And I open the Roadmap
    Then the roadmap item of the finding "minimist 1.2.5" lists 2 finding lines
    And the roadmap item of the finding "minimist 1.2.5" does not list the finding "axios 0.21.1"

  # #169: after a PR merge the project's local main stays behind origin/main, and a scan read the clone as it was:
  # every tool said it was up to date. The project's main is pushed to a remote (a bare repository in the scenario's
  # scratch folder); after the tools ran, the remote's main gets 3 commits (merged elsewhere, already fetched by the
  # clone). npm audit, OSV-Scanner, gitleaks and (#155) Semgrep read the clone's commit, so all four are behind the
  # remote; the platform alerts do not apply (no GitHub repository). "Update the stale ones" brings main up to the
  # remote first.
  @issue-169
  Scenario: Tools whose last scan is behind the remote are stale, and Update the stale ones brings main up to it first
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    And the project "billing-service" has its main pushed to a remote
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And the remote of the project "billing-service" gets 3 new commits on main
    And I reload the app
    And I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the Security tab shows the tool "npm-audit" as stale, "3 commits on the remote since then"
    And the Security tab shows the tool "gitleaks" as stale, "3 commits on the remote since then"
    And the Security tab offers "Update the stale ones (4)"
    When I update the stale security tools
    Then the main of the project "billing-service" is at its remote's main
    And the Security tab shows the tool "npm-audit" as up to date
    And the Security tab shows the tool "gitleaks" as up to date
    And the Security tab offers "Update the stale ones (0)"

  # #169: a clone with uncommitted changes cannot be fast-forwarded: the tools still run, on the commit the clone is
  # at, and the tab says why main was not brought up to the remote and which commit the tools read.
  @issue-169
  Scenario: When the project's main cannot be brought up to the remote, Run all says why and names the commit the tools read
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    And the project "billing-service" has its main pushed to a remote
    And the remote of the project "billing-service" gets 2 new commits on main
    And the project "billing-service" has an uncommitted change to "src/billing.js"
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    Then the Security tab says main could not be brought up to the remote because of uncommitted changes
    And the Security tab names the commit of the project "billing-service" the tools read
    And the main of the project "billing-service" is still 2 commits behind its remote

  # #208: a prioritized package whose findings are all gone at the latest scan (fixed on main by another change) is
  # fixed: the tab shows it as such, not as an open package to work on. The simulated tools always report the demo's
  # findings, so the later scan is written into the project's findings store, then the app reloads.
  @issue-208
  Scenario: A package whose findings are all gone at the latest scan is shown as fixed
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I create the issue and prioritize the package of the finding "minimist 1.2.5"
    And a later scan of main no longer reports any finding of the package of the finding "minimist 1.2.5"
    And I reload the app
    And I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the package of the finding "minimist 1.2.5" is shown as fixed, with nothing left to do

  # #208: the package's planned roadmap item is not started for nothing: it is shown as already fixed (done or
  # skipped). A done item is listed under All.
  @issue-208
  Scenario: The planned roadmap item of a package already fixed on main is shown as already fixed, not started
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run all the security tools
    And I create the issue and prioritize the package of the finding "minimist 1.2.5"
    And a later scan of main no longer reports any finding of the package of the finding "minimist 1.2.5"
    And I reload the app
    And I open "Backlog" in the sidebar
    And I choose the project "billing-service" in the header
    And I open the Roadmap
    And I switch the roadmap to "All"
    Then the roadmap item of the finding "minimist 1.2.5" is shown as already fixed, not started

  # #196: on Linux (and macOS without Homebrew) a missing OSV-Scanner or gitleaks only had prose ("Install
  # OSV-Scanner from https://github.com/google/osv-scanner/releases ..."), no Install button. Now Install downloads
  # the verified release binary into Craftorio's tools folder. The engine answers as Linux whatever machine runs
  # the suite (simulation only); the project has only a Cargo.lock, which suggests OSV-Scanner.
  @issue-196
  Scenario: On a Linux engine, a missing OSV-Scanner offers Install
    Given the app is open on a Linux engine without the security tool "osv-scanner"
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a Cargo.lock
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the Security tab lists the tool "osv-scanner" as "Not installed"
    And the Security tab offers Install on the tool "osv-scanner"

  # #196: the download is simulated under CRAFTORIO_SIMULATION_ONLY (no network): it succeeds and the tool is
  # found from then on.
  @issue-196
  Scenario: Install downloads OSV-Scanner and the tool turns installed
    Given the app is open on a Linux engine without the security tool "osv-scanner"
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a Cargo.lock
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I install the security tool "osv-scanner"
    Then the Security tab shows the tool "osv-scanner" as installed, ready to run
    And the Security tab lists the tool "osv-scanner" as "Never run"

  # #196: a failed download (offline, rate limit, checksum mismatch; here the simulated download fails with a
  # checksum mismatch) keeps the prose with the release link and shows the error.
  @issue-196
  Scenario: A failed download keeps the release link and shows the error
    Given the app is open on a Linux engine without the security tool "osv-scanner", whose download fails with "checksum mismatch"
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a Cargo.lock
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I install the security tool "osv-scanner"
    Then the Security tab shows the error "checksum mismatch" on the tool "osv-scanner"
    And the tool "osv-scanner" is still not installed and points to "https://github.com/google/osv-scanner/releases"
