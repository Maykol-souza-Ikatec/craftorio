@screen-security
Feature: The Security tab runs the phase-2 tools: code, workflows, Electron and containers
  Phase 2 of the Security tab (#155, after #154): Semgrep, Electronegativity, Trivy, zizmor and actionlint are no
  longer "soon". Each is suggested when it applies to the project (code for Semgrep, an electron dependency for
  Electronegativity, a Dockerfile for Trivy, .github/workflows for zizmor and actionlint), runs like the phase-1
  tools and its output becomes the same findings. A code finding names its file and line and opens it in the Code
  tab. A vulnerable dependency Trivy and OSV-Scanner both report is one finding, with both tools.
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

  @issue-155
  Scenario: A code finding shows its file and line and opens the file in the Code tab
    Given the app is open
    And the workspace has a git project "billing-service" with a JavaScript and a Python file and no architecture report
    When I open "Projects" in the sidebar
    And I open the project "billing-service" from the Projects screen
    And I open the "Security" project tab
    And I run the security tool "semgrep"
    Then the finding "src/billing.js" offers to open "src/billing.js:12"
    When I open the file of the finding "src/billing.js"
    Then the project tab "Code" is selected
    And the Code tab shows the file "src/billing.js" at line 12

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
