@screen-roadmap-items
Feature: A roadmap station's pill stays readable in a narrow column
  On the Roadmap, the station a run is at shows a pill ("Waiting for you", "Esperando você" in Portuguese).
  The pill is drawn above the track line that joins the stations, so no line ever crosses its text, and it
  stays inside its column: when its label does not fit it is cut with an ellipsis and its tooltip gives the
  whole text (#213).

  # #213: a live Feature run (Validated) developed and now waits at its developer_check gate, the Develop
  # station's pill. The window is at its minimum size, where the lane's columns are narrowest and the
  # Portuguese label is the longest. "No line over the text": every point of the pill's label that shows is
  # the pill itself, never the track of the station after it.
  @issue-213
  Scenario: In Português (Brasil), the "Esperando você" pill is not crossed by the track at the narrowest width
    Given the app is open in "Português (Brasil)" at its minimum window size
    And the roadmap has an item "Salvar rascunho perde o título" waiting for me at the "Develop" station
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the "Develop" station of the roadmap item "Salvar rascunho perde o título" shows the pill "Esperando você"
    And no track line is drawn over the pill of the "Develop" station of the roadmap item "Salvar rascunho perde o título"
    And the pill of the "Develop" station of the roadmap item "Salvar rascunho perde o título" stays inside its station, on one line
    And the pill of the "Develop" station of the roadmap item "Salvar rascunho perde o título" is cut with an ellipsis when it does not fit, and its tooltip reads "Esperando você"

  @issue-213
  Scenario: In English, the "Waiting for you" pill is not crossed by the track at the narrowest width
    Given the app is open in "English" at its minimum window size
    And the roadmap has an item "Saving a draft loses its title" waiting for me at the "Develop" station
    When I open "Backlog" in the sidebar
    And I open the Roadmap
    Then the "Develop" station of the roadmap item "Saving a draft loses its title" shows the pill "Waiting for you"
    And no track line is drawn over the pill of the "Develop" station of the roadmap item "Saving a draft loses its title"
    And the pill of the "Develop" station of the roadmap item "Saving a draft loses its title" stays inside its station, on one line
    And the pill of the "Develop" station of the roadmap item "Saving a draft loses its title" is cut with an ellipsis when it does not fit, and its tooltip reads "Waiting for you"
