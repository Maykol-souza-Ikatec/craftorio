@screen-security
Feature: The code review's security notes show on the run and go to the Security tab with one click
  The code reviewer also reviews the change's security (#203). A finding that does not block the run (medium
  or low severity, or below high confidence) never stops it: the run's summary (and its PR body) lists it
  under "Security notes" with its CWE, severity and place, and each note goes to the project's Security tab
  with one click, where it is a finding "from the review". A run whose review found nothing shows no
  "Security notes" section.

  # What these scenarios stand on (#203):
  # - The seeded run is a finished, successful simulated Feature run of the demo project "demo-app" (its
  #   events.jsonl and summary.json written into the scratch workspace, as narrow-panels.steps.js seeds runs):
  #   develop, then code_review, whose step.finished output carries the reviewer's non-blocking findings:
  #   output.results.reviewer.security_findings = [{ cwe: 'CWE-79', severity: 'medium', confidence: 'medium',
  #   exploit, file: 'src/x.js', line: 12, fix }] (empty for a run without notes). The review approved:
  #   the run was never sent back to the developer (one develop visit, one code_review visit).
  # - On the Run screen (Details), the run's summary holds data-testid="security-notes" (its heading
  #   "Security notes"), one data-testid="security-note" per finding (its CWE, severity and file), each with
  #   a button data-testid="security-note-send" ("Send to Security tab"); once sent, the note carries
  #   data-sent="true".
  # - On the Security tab, the sent note is a data-testid="security-finding" (its CWE and file) whose
  #   data-testid="security-finding-source" says it comes from the review.

  @issue-203
  Scenario: A run whose review left security notes lists them in its summary with their CWE and severity, never a blocker
    Given the app is open
    And the demo project has a finished run "sec00203" whose last code review left a "medium" security note "CWE-79" on "src/x.js" and a blocking "critical" finding "CWE-89" on "src/db/orders.js"
    When I open the run "sec00203" from the runs list
    Then the run's summary has a "Security notes" section
    And the security note "CWE-79" reads the severity "medium" and the file "src/x.js"
    And the security notes do not list "CWE-89"

  @issue-203
  Scenario: Sending a security note to the Security tab lists it there as a finding from the review
    Given the app is open
    And the demo project has a finished run "snd00203" whose code review left a "low" security note "CWE-352" on "src/routes/settings.js"
    When I open the run "snd00203" from the runs list
    And I send the security note "CWE-352" to the Security tab
    Then the security note "CWE-352" says it was sent to the Security tab
    When I open "Projects" in the sidebar
    And I open the project "demo-app" from the Projects screen
    And I open the "Security" project tab
    Then the Security tab lists the finding "CWE-352" in "src/routes/settings.js" from the review

  @issue-203
  Scenario: A run whose review found no security issue shows no "Security notes" section
    Given the app is open
    And the demo project has a finished run "cln00203" whose code review left no security note
    When I open the run "cln00203" from the runs list
    Then the run's summary has no "Security notes" section
