@screen-run-3d
Feature: The run's 3D view
  The 3D button on the Run screen opens the run in 3D, a full-window overlay. Its scene is drawn on
  demand (#388): it draws while something moves (a robot at work, the beacon of a live run) and
  stays still while nothing changes (a finished run, a run waiting); closing the view or minimising
  the window stops its drawing. The frames are counted with a spy on the WebGL draw calls of the
  overlay's canvas (features/steps/run3d.steps.js).

  # #221: the 3D view draws with WebGL, so its journeys run in the release lane (@webgl, software WebGL in
  # features/steps/fixtures.js). One journey for a finished run (#388's still scene, #833's HUD cards), one
  # for a live run (#388: drawing while live, stopping while minimised and once closed).
  # The run "-tok00833" is seeded finished (fronts/build/features/steps/turn-costs.steps.js): one developer
  # turn with 1,200 input, 3,400 output, 52,000 cache read and 8,000 cache creation tokens, so only the
  # shapes of the figures are checked. The HUD's Cost card shows the effective price per million tokens
  # under the cost, a Tokens card the run's total with its output and its share of cache reads under it,
  # and every kind of token in its tooltip.
  @webgl @issue-388 @issue-833
  Scenario: A finished run's 3D view stays still once drawn, and its HUD shows the cost per million tokens, then the tokens, Elapsed last
    Given the app is open with costs shown in dollars
    And the demo project has a finished AI Development run "tok00833"
    And its "developer" turn ran on the known model "claude-opus-5-5" at 1.37
    When I open "Runs" in the sidebar
    And I search the runs for "tok00833"
    And I view the run "tok00833" from the list
    And I open the run's 3D view
    And the 3D scene has drawn
    Then the 3D view draws no frames for 2 seconds
    And the 3D view's HUD cards are, in order, "visits, cost, tokens, elapsed"
    And the 3D view's Cost card shows "$1.37" with a price per million tokens under it
    And the 3D view's Tokens card shows a total with its output and cache read share under it
    And the 3D view's Tokens card lists every kind of token in its tooltip

  # Slow simulated turns (#368) keep an agent at work long enough to watch the live scene
  # @serial: its frame rate is measured; in software WebGL next to the parallel lane's scenarios it fell to 4 per second
  @webgl @issue-388 @serial
  Scenario: A live run's 3D view keeps drawing, stops while the window is minimised, draws again once restored, and closing it removes its canvas
    Given the app is open with slow simulated turns
    When I start a simulated run with the task "Add a /health endpoint"
    And an agent's turn of the run is under way
    And I open the run's 3D view
    And the 3D scene has drawn
    Then the 3D view keeps drawing frames
    When I minimise the app's window
    Then the 3D view draws no frames for 2 seconds
    When I restore the app's window
    Then the 3D view keeps drawing frames
    When I close the 3D view
    Then no 3D canvas remains
    And the 3D view draws no frames for 2 seconds
