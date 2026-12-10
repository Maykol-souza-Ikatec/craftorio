@screen-mockups
Feature: Project mockups in Plan & Design
  Plan & Design > Mockups keeps a project's screen mockups in the workspace (never in the project's
  repository). A project without mockups shows an empty state whose next step builds the project's UI
  kit, with its cost estimate, and that offers a draft without a kit: the kit is required to freeze a
  mockup, not to draw one. A mockup made from a prompt by the designer
  (simulated here) shows as a card in the gallery. A mockup opens in its own editor window: its
  canvas shows the screen, and clicking an element of it selects that element for the designer's
  chat, shown as a chip in the chat's composer.

  # #345 the UI kit is required to freeze, not to draw (design frame Ci): the empty state's one filled next step
  # builds the project's UI kit, a secondary "Draw a draft without a kit" says the draft cannot be frozen until
  # the kit exists; while the kit builds, its moments with the elapsed time and the usual duration. The simulated
  # kit build is slowed by the E2E hook CRAFTORIO_E2E_KIT_DELAY_MS (simulation only, see the steps file).
  @issue-625 @issue-345
  Scenario: A project without a UI kit shows the empty state whose next step builds the kit after its cost estimate, and the build's moments while it runs
    Given the app is open with a UI kit that takes 20 seconds to build
    When I open "Mockups" in the sidebar
    Then the Mockups screen says the project has no mockups yet
    And the Mockups screen estimates building the visual kit at "$1.50" to "$4.00"
    And the Mockups screen's next step is "Build the project's UI kit", and "Draw a draft without a kit" says the draft cannot be frozen until the kit exists
    When I choose "Build the project's UI kit" on the Mockups screen
    Then the Mockups screen shows the kit's moments "Reading the code, Building the components, Checking lint and axe" with the elapsed time and the usual duration

  # #345 a mockup drawn in a project without a kit is a draft (design frame Ci): the canvas' chip says so, and
  # freezing never becomes the next step: the bottom bar's next step builds the kit and says why
  # #503: the Mockups gallery draws its icons with the UI kit's icon set
  @issue-625 @issue-345 @issue-503
  Scenario: A mockup created from a prompt without a UI kit shows as a card in the gallery, and its editor marks it a draft that cannot be frozen before the kit
    Given the app is open
    When I open "Mockups" in the sidebar
    And I create the mockup "Orders dashboard" from the prompt "A table of the latest orders with an Export button"
    Then the Mockups gallery shows the mockup "Orders dashboard"
    And every icon on the screen comes from the kit
    When I open the mockup "Orders dashboard" in its editor window
    Then the mockup's canvas still shows v1 with the chip "Draft · no kit"
    And the mockup editor's next step is "Build the project's UI kit"
    And the mockup editor's bottom bar says "build the UI kit before freezing" and offers no "Freeze"

  # journey (#220): four originals in one walk of the editor window: the canvas and its selection chip (#625), the
  # live link waiting for the security review (#837), the Phone frame and a new variant (#835), then the review
  # with its cost estimate first (#836). #343: the slim header (name, variant, version, one health pill), the
  # toolbar over the canvas and the bottom bar; Share sits in the More menu, disabled with its reason; the review
  # is the bottom bar's next step. #344: the designer is a drawer, closed by default; a clicked element shows the
  # floating selection bar, whose Ask the designer opens the drawer (with the cost of a turn and of the mockup so
  # far, no longer a header line); the drawer is closed again before the review (an open drawer's next step is
  # sending to the designer, design frame Cd). #345: the project has its UI kit, so the review (then Freeze) is
  # the next step and not "Build the project's UI kit".
  @issue-625 @issue-835 @issue-836 @issue-837 @issue-343 @issue-344 @issue-345
  Scenario: The mockup editor puts a clicked element in the chat, waits for the security review to share, keeps a new variant and reviews the screen after its cost estimate
    Given the app is open
    And the project has a visual kit with the token "--color-primary" and the component "Button/primary"
    And the project has the mockup "Orders dashboard" with a button "Export"
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    Then the mockup editor window shows the canvas
    And the mockup editor shows the slim header with only "Orders dashboard", its variant, its version and its health pill, the toolbar and the bottom bar
    And the mockup editor's "bottom bar" offers "Ask the designer, Versions, Kit, More"
    And the designer drawer is closed
    And the mockup editor's "Share" is unavailable and says "security review"
    When I click "Export" on the mockup's canvas
    Then the mockup editor's "selection bar" offers "Ask the designer, Link to a screen, Promote to the kit"
    And the designer drawer is closed
    When I choose "Ask the designer" in the mockup editor's "selection bar"
    Then the designer drawer is open and shows the cost of each turn and of this mockup so far
    And the designer chat shows a selection chip for "Export"
    When I choose "Close" in the mockup editor's "designer drawer"
    Then the designer drawer is closed
    When I switch the mockup editor's frame to "Phone"
    Then the mockup's canvas is 390 pixels wide
    When I create the variant "bold" of the mockup
    Then the mockup editor shows "bold" as the current variant
    When I choose "Review this screen" in the mockup editor
    Then the mockup editor shows a cost estimate to confirm before it runs
    When I confirm the mockup editor's cost estimate
    Then the designer chat shows the review's findings on kit conformance, accessibility and layout

  # #343 canvas first: a new path (zoom, panning and the keyboard's Focus mode) the journey above, already holding
  # four originals, does not walk. The Desktop frame is 1440 px wide at its real size, scaled to fit by default.
  # #360 the toolbar as the frozen frame Ca: the labelled segments Draw | Interact and Desktop | Tablet | Phone,
  # one zoom group whose value opens Fit, 100% and 50%, Focus with its label.
  @issue-343 @issue-360
  Scenario: The mockup editor shows the whole screen at its real size scaled to fit, pans inside the canvas at 100%, and Focus hides everything but the way out
    Given the app is open
    And the project has the mockup "Orders dashboard" with a button "Export"
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    Then the mockup's canvas is 1440 pixels wide
    And the mockup is shown whole inside the canvas, scaled to fit
    And the mockup editor's "toolbar" offers "Draw, Interact, Desktop, Tablet, Phone, Focus"
    And the mockup editor's tooltip of "Focus" names the shortcut "F"
    And the mockup editor's toolbar shows "Draw" pressed and "Interact" not
    When I choose "Interact" in the mockup editor's "toolbar"
    Then the mockup editor's toolbar shows "Interact" pressed and "Draw" not
    When I choose "Draw" in the mockup editor's "toolbar"
    Then the mockup editor's toolbar shows "Draw" pressed and "Interact" not
    When I set the mockup's zoom to "100%"
    And I drag the mockup's canvas sideways
    Then the mockup's canvas has panned inside itself and the window does not scroll sideways
    When I set the mockup's zoom to "50%"
    And I set the mockup's zoom to "Fit"
    Then the mockup is shown whole inside the canvas, scaled to fit
    When I press "F" in the mockup editor
    Then the mockup editor shows only the canvas and "Leave focus"
    When I press "Escape" in the mockup editor
    Then the mockup editor shows the slim header with only "Orders dashboard", its variant, its version and its health pill, the toolbar and the bottom bar

  # #360 the toolbar's visual baseline at the frozen frames' size (1440x900, dark as Ca.dc.html), compared by the
  # UI Reviewer with craftorio-docs assets/issues/mockups-redesign/Ca.dc.html; features/__screenshots__, made on
  # purpose with npm run test:e2e:update -- --grep @issue-360
  @issue-360 @visual
  Scenario: The mockup editor's toolbar looks like its baseline, the frozen frame Ca
    Given the app is open in the dark theme in a 1440x900 window
    And the project has the mockup "Orders dashboard" with a button "Export"
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    Then the mockup editor's "toolbar" looks like the baseline "mockups-toolbar-ca.png"

  # journey (#220): the Kit tab's list (#835), then one of its components opened large (#191)
  @issue-191 @issue-835
  Scenario: The Kit tab lists the kit's tokens and components with a live preview, and a component opens large on another background and width
    Given the app is open
    And the project has a visual kit with the token "--color-primary" and the component "Button/primary"
    When I open "Mockups" in the sidebar
    And I open the Kit tab of the Mockups screen
    Then the Kit tab lists the token "--color-primary"
    And the Kit tab lists the component "Button/primary" with a preview
    When I open the component "Button/primary" in the Kit tab
    And I show it on the "Light" background at the "768" width
    Then the Kit tab's stage shows the component "768" wide on the "light" background

  # #343: Compare is reached from the bottom bar's Versions. #344: Versions opens the versions and variants as a
  # strip in a bottom drawer, Compare is a mode of that strip.
  @issue-835 @issue-343 @issue-344
  Scenario: Comparing the two latest versions shows them side by side with the changed nodes highlighted
    Given the app is open
    And the project has the mockup "Orders dashboard" with a button "Export"
    And the mockup "Orders dashboard" has a newer version where the button reads "Download"
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    And I choose "Versions" in the mockup editor's "bottom bar"
    Then the mockup editor shows the versions strip at the bottom with "v2" and "v1"
    And the mockup editor's "versions strip" offers "Compare"
    When I compare the two latest versions of the mockup
    Then the comparison shows the version with "Export" beside the version with "Download"
    And the comparison highlights the changed nodes

  # #220: not in the editor journey above: it already holds four originals, and this one leaves the editor for the
  # Start panel. #343: the bottom bar's one next step walks Review this screen, Freeze, then (a mockup attached to
  # no Discovery card) Start a development run. #345: freezing needs the project's UI kit.
  @issue-836 @issue-343 @issue-345
  Scenario: Starting a development run from the editor opens the Start panel with the mockup's frozen version and starts no run
    Given the app is open
    And the project has a visual kit with the token "--color-primary" and the component "Button/primary"
    And the project has the mockup "Orders dashboard" with a button "Export"
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    Then the mockup editor's next step is "Review this screen"
    When I choose "Review this screen" in the mockup editor
    And I confirm the mockup editor's cost estimate
    Then the mockup editor's next step is "Freeze"
    When I choose "Freeze" in the mockup editor
    And I choose "Freeze without creating issues now" in the mockup editor
    Then the mockup editor's next step is "Start a development run"
    When I choose "Start a development run" in the mockup editor
    Then the Start panel's input "mockup" holds the current version of the mockup "Orders dashboard"
    And the run status shows "idle"

  # #343: the More menu lists its actions, Prepare issues disabled until a version is frozen; a mockup attached to
  # a Discovery card ends its next steps on Prepare issues. #345: freezing needs the project's UI kit.
  @issue-836 @issue-343 @issue-345
  Scenario: Preparing issues from a version opens the commit dialog with the selected region cropped and files nothing before confirming
    Given the app is open
    And the project has a visual kit with the token "--color-primary" and the component "Button/primary"
    And the project has the mockup "Orders dashboard" with a button "Export"
    And the mockup "Orders dashboard" is attached to the Discovery card "Export the orders", in Ready and 90% clear
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    And I click "Export" on the mockup's canvas
    Then the mockup editor's "More menu" offers "Export .zip, Attach to a Discovery card, Prepare issues, Share, Delete this screen"
    And the mockup editor's "Prepare issues" is unavailable and says "Freeze a version first"
    When I choose "Review this screen" in the mockup editor
    And I confirm the mockup editor's cost estimate
    Then the mockup editor's next step is "Freeze"
    When I choose "Freeze" in the mockup editor
    Then the mockup editor's next step is "Prepare issues"
    When I choose "Prepare issues" in the mockup editor
    Then the commit dialog lists the proposed issues with 1 cropped region
    And no issue has been filed to the project's backlog

  @issue-837
  Scenario: Exporting the chosen mockups to the repository opens the Start panel on the export workflow and starts no run
    Given the app is open
    And the project has the mockup "Orders dashboard" with a button "Export"
    And the project has the mockup "Settings page" with a button "Save"
    When I open "Mockups" in the sidebar
    And I export only the mockup "Orders dashboard" to the repository, making the kit the official design system
    Then the Start panel opens on the workflow "mockups-export.yaml" with the mockup "Orders dashboard" and without "Settings page"
    And the run status shows "idle"

  # #343: where the components come from is in the health pill's details. #345 the Kit drawer (design frame Cj):
  # the kit's components this mockup uses with their counts, the components new in this mockup with "Promote to
  # the kit"; choosing a component outlines its uses on the canvas; the kit's health (lint, axe, Storybook) is
  # the health pill's details. A mockup's element names its component with data-kit (the canvas' inspector
  # reads it); a data-kit the kit does not hold is new in this mockup.
  @issue-837 @issue-343 @issue-345
  Scenario: The editor's Kit drawer counts the kit's components the mockup uses, offers to promote the new ones, outlines a component's uses on the canvas, and the health pill says the static kit is used without Storybook
    Given the app is open
    And the project has no Storybook
    And the project has a visual kit with the token "--color-primary" and the component "Button/primary"
    And the project has the mockup "Orders dashboard" with 2 "Button/primary" of the kit and a "Promo banner" not in the kit
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    And I choose "Kit" in the mockup editor's "bottom bar"
    Then the Kit drawer lists "Button/primary" used 2 times and "Promo banner" new in this mockup with "Promote to the kit"
    When I choose "Button/primary" in the mockup editor's "Kit drawer"
    Then the mockup's canvas outlines the 2 uses of "Button/primary" and not "Promo banner"
    When I choose "Promo banner" in the mockup editor's "Kit drawer"
    Then the mockup's canvas outlines the 1 uses of "Promo banner" and not "Button/primary"
    When I choose "Promo banner" in the mockup editor's "Kit drawer"
    Then the mockup's canvas outlines neither "Promo banner" nor "Button/primary"
    When I open the mockup editor's health pill
    Then the mockup editor's health pill details "lint, axe, Storybook"
    And the mockup editor says the screen uses the static kit because the project has no Storybook

  @issue-189
  Scenario: While the kit's components are being mapped the Mockups screen shows a loader, then the components without a reload
    Given the app is open
    And the project's visual kit has the token "--color-primary" and its components are being mapped
    When I open "Mockups" in the sidebar
    Then the Mockups screen shows the loader "Loading the kit's components…" with a link to open the run
    And the kit's badge reads "Mapping components"
    When the mapping of the kit's components ends with the component "Button/primary"
    Then the Mockups screen no longer shows the kit's loader
    And the kit's badge reads "Kit ready"
    When I open the Kit tab of the Mockups screen
    Then the Kit tab lists the component "Button/primary" with a preview

  @issue-189
  Scenario: A failed mapping of the components leaves the kit with its tokens only, a warning and Retry
    Given the app is open
    And the project's visual kit has the token "--color-primary" and the mapping of its components failed
    When I open "Mockups" in the sidebar
    Then the Mockups screen warns that the kit's components could not be mapped and offers "Retry"
    And the Mockups screen does not show the kit's loader
    When I open the Kit tab of the Mockups screen
    Then the Kit tab lists the token "--color-primary"

  @issue-192
  Scenario: A mockup the designer is drawing shows "Drawing…" in the gallery and a loader in its editor
    Given the app is open
    And the designer is drawing the mockup "Orders dashboard"
    When I open "Mockups" in the sidebar
    Then the Mockups gallery card of "Orders dashboard" shows "Drawing…"
    When I open the mockup "Orders dashboard" in its editor window
    Then the mockup editor shows "The designer is drawing Orders dashboard…" instead of the canvas
    And the designer chat cannot be written in

  @issue-192
  Scenario: A mockup the designer failed to draw shows "Failed" in the gallery with "Try again"
    Given the app is open
    And the designer failed to draw the mockup "Orders dashboard"
    When I open "Mockups" in the sidebar
    Then the Mockups gallery card of "Orders dashboard" shows "Failed" with "Try again"
    And the Mockups gallery card of "Orders dashboard" does not show "Drawing…"

  # #344 the designer's moments on a screen that already has a version (a new path: a turn still drawing, then a
  # failed turn; #192 above is the first version). The simulated designer is slowed or made to fail by the E2E
  # hooks CRAFTORIO_E2E_DESIGNER_DELAY_MS / CRAFTORIO_E2E_DESIGNER_FAIL (simulation only, see the steps file).
  # Requests sent while it draws wait in the drawer's queue and go to the designer together, in one turn, once the
  # version on its way is drawn (by the bottom bar's next step "Send 2 requests…" of design frame Cd, or on their own).
  @issue-344
  Scenario: While the designer draws the next version the canvas keeps the current one, and requests sent meanwhile wait in a queue and go together afterwards
    Given the app is open with a designer that takes 20 seconds per turn
    And the project has the mockup "Orders dashboard" with a button "Export"
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    And I choose "Ask the designer" in the mockup editor's "bottom bar"
    Then the designer drawer is open and shows the cost of each turn and of this mockup so far
    When I send "Make the Export button green" in the designer chat
    Then the designer drawer says "Drawing v2" and how long it has taken, with no usual time before a turn is measured
    And the mockup's canvas still shows v1 with the chip "v2 on its way"
    When I send "Add a Print button" in the designer chat
    And I send "Move the title to the left" in the designer chat
    Then the designer drawer's queue holds "Add a Print button" and "Move the title to the left"
    And the mockup editor shows v2 on the canvas
    And the designer gets "Add a Print button" and "Move the title to the left" together in one request

  @issue-344
  Scenario: When the designer fails to draw the next version the editor says what failed, keeps the current version and offers Try again
    Given the app is open with a designer whose first turn fails
    And the project has the mockup "Orders dashboard" with a button "Export"
    When I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in its editor window
    And I choose "Ask the designer" in the mockup editor's "bottom bar"
    And I send "Make the Export button green" in the designer chat
    Then the designer drawer says the designer could not draw v2 and why
    And the mockup's canvas still shows v1 with the chip "v2 failed · v1 kept"
    And the mockup editor's next step is "Try again"
    When I choose "Try again" in the mockup editor
    Then the mockup editor shows v2 on the canvas

  # #194: the New mockup dialog chooses the designer's provider and model (window.ChatModels), Claude Code /
  # Fable 5.2 by default and recommended for mockups; the estimate follows the chosen model; the choice is
  # remembered per project and the editor's chat uses the model the screen was made with. The CLIs are
  # made ready (or missing) by the simulation hooks CRAFTORIO_E2E_CLI_READY / CRAFTORIO_E2E_CLI_MISSING, so
  # the real machine's CLIs do not matter; the simulated designer calls no model whatever is selected.
  @issue-194
  Scenario: New mockup proposes Claude Code with Fable 5.2, recommended for mockups, and its estimate names Fable
    Given the app is open on a machine where "Claude Code" and "Codex CLI" are ready
    When I open "Mockups" in the sidebar
    And I open the New mockup dialog
    Then the New mockup dialog has the provider "Claude Code" and the model "Fable 5.2" selected
    And the New mockup dialog recommends "Fable 5.2" for mockups
    And the New mockup estimate names "Fable"

  @issue-194
  Scenario: A mockup created with Codex in simulation keeps Codex's model in its chat and for the next mockup
    Given the app is open on a machine where "Claude Code" and "Codex CLI" are ready
    When I open "Mockups" in the sidebar
    And I open the New mockup dialog
    And I choose the provider "Codex CLI" and the model "gpt-6-luna" in the New mockup dialog
    Then the New mockup estimate names "Luna" and not "Fable"
    When I create the mockup "Orders dashboard" from the prompt "A table of the latest orders with an Export button" in the New mockup dialog
    Then the Mockups gallery shows the mockup "Orders dashboard"
    When I open the mockup "Orders dashboard" in its editor window
    Then the mockup editor window shows the canvas
    And the designer chat's model is "gpt-6-luna"
    When I open the New mockup dialog
    Then the New mockup dialog has the provider "Codex CLI" and the model "gpt-6-luna" selected
    And the New mockup dialog recommends "Fable 5.2" for mockups

  @issue-194
  Scenario: A CLI that is not installed is offered disabled with the reason
    Given the app is open on a machine where "Claude Code" and "Codex CLI" are ready and "Grok Build" is not installed
    When I open "Mockups" in the sidebar
    And I open the New mockup dialog
    Then the New mockup dialog offers "Grok Build" disabled because it is not installed

  # #195: in a browser on the engine server's web address (web mode) the editor opens inside the page,
  # a full screen view over the shell with the same canvas, selection and designer chat, instead of the
  # toast "The editor window opens in the desktop app"; Close returns to the gallery. The canvas and the
  # Kit tab's samples are served by the engine over HTTP (never mockup://, which nothing serves remotely).
  # The served engine and its browser UI: features/support/served.js ("the engine is served on this
  # machine", "I open the served UI in the browser", engine-version.steps.js; Setup done:
  # terminal-paste.steps.js). "The served engine's project is" creates the project through the engine's
  # HTTP API and makes it the scenario's project, so the seeding steps above write into the served
  # workspace. The simulated designer answers "Simulated designer: noted "<message>"".
  # journey (#220): the editor in the page answers in its chat, then Close returns to the gallery
  @issue-195
  Scenario: In a browser on the engine server, a mockup opens in the page, its designer chat answers a message, and closing it returns to the gallery
    Given the engine is served on this machine
    And the served engine's project is "demo-app"
    And the served engine's first-run Setup is done
    And the project has the mockup "Orders dashboard" with a button "Export"
    When I open the served UI in the browser
    And I open "Mockups" in the sidebar
    And I open the mockup "Orders dashboard" in the page
    Then the mockup editor fills the page instead of the gallery
    And no toast says "The editor window opens in the desktop app"
    And the mockup's canvas shows "Orders dashboard" served by the engine
    When I click "Export" on the mockup's canvas
    Then the designer chat shows a selection chip for "Export"
    When I send "Make the Export button green" in the designer chat
    Then the designer chat shows my message "Make the Export button green" and the designer's reply to it
    When I close the mockup editor in the page
    Then the page shows no mockup editor
    And the Mockups gallery shows the mockup "Orders dashboard"

  @issue-195
  Scenario: In a browser on the engine server, the Kit tab's sample of a component is served by the engine and not blank
    Given the engine is served on this machine
    And the served engine's project is "demo-app"
    And the served engine's first-run Setup is done
    And the project has a visual kit with the token "--color-primary" and the component "Button/primary"
    When I open the served UI in the browser
    And I open "Mockups" in the sidebar
    And I open the Kit tab of the Mockups screen
    Then the Kit tab's sample of "Button/primary" is served by the engine and shows the component
