@screen-settings-execution
Feature: Settings shows and clears the Rust build cache (#200)
  The runs of a Rust project share Cargo target folders under the workspace's cache/cargo/<project>/<toolchain>,
  so a run no longer rebuilds every crate from nothing. Settings › General shows that cache next to the
  dependency cache: its folder, its size, and Clear, which removes the toolchains' folders. With nothing
  cached there is nothing to clear.

  @issue-200
  Scenario: Settings shows the Rust build cache's folder and size
    Given the app is open
    And the workspace's Rust build cache holds 2 toolchains of 1 MB each
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    Then the Rust build cache shows its folder and a size of "2 MB"
    And the Rust build cache's Clear button is enabled

  @issue-200
  Scenario: Clearing the Rust build cache empties it
    Given the app is open
    And the workspace's Rust build cache holds 2 toolchains of 1 MB each
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    And I clear the Rust build cache
    Then the Rust build cache's size shows "Empty"
    And the Rust build cache's status says it freed "2 MB"
    And the Rust build cache's Clear button is disabled
    And the workspace's Rust build cache holds no toolchain folders

  @issue-200
  Scenario: An empty Rust build cache has nothing to clear
    Given the app is open
    And the workspace's Rust build cache is empty
    When I open "Settings" in the sidebar
    And I open the "General" settings tab
    Then the Rust build cache's size shows "Empty"
    And the Rust build cache's status says nothing is cached
    And the Rust build cache's Clear button is disabled
