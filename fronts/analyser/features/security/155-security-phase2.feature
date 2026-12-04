@screen-security
Feature: The Security tab runs the phase-2 tools: code, workflows, Electron and containers
  Phase 2 of the Security tab (#155, after #154): Semgrep, Electronegativity, Trivy, zizmor and actionlint are no
  longer "soon". Each is suggested when it applies to the project (code for Semgrep, an electron dependency for
  Electronegativity, a Dockerfile for Trivy, .github/workflows for zizmor and actionlint), runs like the phase-1
  tools and its output becomes the same findings. A code finding names its file and line and opens it in a read-only
  file view at that line (#256), or on the Code tab's map. A vulnerable dependency Trivy and OSV-Scanner both report is one finding, with both tools.
  The app runs in simulation: no tool is started, the recorded outputs of each one are read
  (packages/engine/domains/security/security-demo.js).

  # The seeded project has src/billing.js and tools/export.py (code: Semgrep), a workflow under .github/workflows
  # (zizmor and actionlint) and electron in its package.json (Electronegativity). The recorded Semgrep output has
  # one finding on src/billing.js, line 12.
  @issue-155
  Scenario: The phase-2 tools that fit the project are suggested, and running Semgrep lists its code finding
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a GitHub Actions workflow
    And the project "billing-service" depends on electron
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the Security tab lists the tool "semgrep" as "Never run"
    And the Security tab lists the tool "electronegativity" as "Never run"
    And the Security tab lists the tool "zizmor" as "Never run"
    And the Security tab lists the tool "actionlint" as "Never run"
    When I run the security tool "semgrep"
    Then the Security tab shows the tool "semgrep" as up to date
    And the finding "src/billing.js" was found by "Semgrep"

  # #255, same walk (extended, no new scenario): a later Semgrep scan reports 205 findings of one rule over five
  # folders (one package: they share the rule) and one finding with no file. The big package shows its first 20
  # findings by file then line, "Show 185 more" expands the rest and "Show less" folds them back, the expanded state
  # survives the redraw an unchecked finding makes; its count counts the checked findings folded or not, and
  # "Uncheck all" / "Check all" act on the whole package. Its header names 3 folders and "+ 2 folders" (all five in
  # its tooltip), and over ~200 findings it suggests splitting by folder. The finding with no file shows its rule
  # and title, never a bare ":7". (The findings are written into the project's findings store, then the app reloads.)
  # #256: opening the finding's file:line shows the file in the tab's read-only file view, scrolled to line 12 (the
  # recorded Semgrep finding is single-line: only that line is marked), the finding's title, rule, severity and tool
  # beside the code; "Show on the map" still opens the Code tab's City at the file, with its banner.
  @issue-155 @issue-255 @issue-256
  Scenario: A code finding shows its file and line, opens the file read-only at its line, and still shows it on the map
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run the security tool "semgrep"
    Then the finding "src/billing.js" offers to open "src/billing.js:12"
    When I open the file of the finding "src/billing.js"
    Then the file view shows "src/billing.js" with only line 12 marked, focused and in view
    And the file view names the finding "RegExp() called with a function argument" found by "Semgrep", its rule "javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp" and its severity "medium"
    And the file view is read-only
    When I show the finding "src/billing.js" on the map
    Then the project tab "Code" is selected
    And the Code tab shows the file "src/billing.js" at line 12
    When a later Semgrep scan of the project "billing-service" reports 205 findings of the rule "javascript.express.security.audit.xss.direct-response-write" over the folders "lib/db/, lib/mail/, src/api/, src/jobs/, src/web/"
    And a later Semgrep scan of the project "billing-service" reports a finding of the rule "generic.secrets.security.detected-generic-secret" titled "Generic secret in a build setting" at line 7, with no file
    And I reload the app
    And I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the package of the finding "lib/db/mod-00.js:5" says "205 findings"
    And the package of the finding "lib/db/mod-00.js:5" shows 20 of its findings by file and line, and offers "Show 185 more"
    And the package of the finding "lib/db/mod-00.js:5" names 3 folders then "+ 2 folders" in its header, and all 5 in its tooltip
    And the package of the finding "lib/db/mod-00.js:5" suggests splitting it by folder
    And the finding of the rule "generic.secrets.security.detected-generic-secret" with no file shows its rule and the title "Generic secret in a build setting", never a bare line
    When I press "Show 185 more" in the package of the finding "lib/db/mod-00.js:5"
    Then the package of the finding "lib/db/mod-00.js:5" shows 205 of its findings by file and line, and offers "Show less"
    When I unselect the finding "src/web/mod-10.js:5" from the package of the finding "lib/db/mod-00.js:5"
    Then the package of the finding "lib/db/mod-00.js:5" shows 205 of its findings by file and line, and offers "Show less"
    When I press "Show less" in the package of the finding "lib/db/mod-00.js:5"
    Then the package of the finding "lib/db/mod-00.js:5" shows 20 of its findings by file and line, and offers "Show 185 more"
    And the package of the finding "lib/db/mod-00.js:5" says "204 findings"
    When I press "Uncheck all" in the package of the finding "lib/db/mod-00.js:5"
    Then the package of the finding "lib/db/mod-00.js:5" says "0 findings"
    When I press "Check all" in the package of the finding "lib/db/mod-00.js:5"
    Then the package of the finding "lib/db/mod-00.js:5" says "205 findings"

  # The Dockerfile suggests Trivy; the recorded Trivy output reports minimist 1.2.5 (CVE-2021-44906), which
  # OSV-Scanner and npm audit report too (GHSA-xvch-5gv4-984h): one finding, not two.
  @issue-155
  Scenario: Trivy and OSV-Scanner reporting the same vulnerability make one finding with both tools
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" has a package-lock.json
    And the project "billing-service" has a Dockerfile
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    Then the Security tab lists the tool "trivy" as "Never run"
    When I run all the security tools
    Then the Security tab shows 1 finding "minimist 1.2.5", found by "OSV-Scanner" and "Trivy"

  # #256: a finding whose file is not in the project says so instead of an empty view. On GitHub, the project's
  # platform alerts apply; their recorded code scanning alert (js/path-injection) is on src/files.js, line 42, a file
  # the seeded folder does not have.
  @issue-256
  Scenario: Opening a code finding whose file is not in the project says the file is missing
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    And the project "billing-service" is on GitHub as "https://github.com/example/billing-service"
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run the security tool "platform-alerts"
    Then the finding "src/files.js" offers to open "src/files.js:42"
    When I open the file of the finding "src/files.js"
    Then the file view says the file "src/files.js" is missing
