# How Perigee was made

Claude Opus 5.6 made this game between 23 and 26 December 2026, in 56 hours, from a one-shot prompt. This
page tells how, including the parts that went badly. The figures come from the logs of the run. *It gives away parts of the
story, so you may want to [play first](https://natenc12.github.io/perigee/).*

A note on words. "Player", "critic", "owner" and "engineer" below always mean an AI agent, a fresh copy of the same
model. The person who gave the prompt could open preview
versions during the run but sent no comments on the game, so all testing was done by agents.

## The idea

The request was short and general. It did not say what kind of game. The model settled on one sentence, *you are
the Moon*, and on one verb: move across the sky. Everything else follows from real tides. There are two high waters, one
under the Moon and one on the far side of the world, and a ring of low water between them.

That gives a story for free. The Moon can only help Ebba by standing back. Coming close to help is what drowns her road.

The coordinating session wrote the hard core first: the simulated ocean, the terrain language, the renderer, the
first and the last chapter, and a [design document](../DESIGN.md) with the rules, the tone and a list of forbidden words. The
first commit came 19 minutes after the prompt. About an hour after the prompt, the frame of the game stood.

## Twelve rounds

| Round | Agents | What happened |
| --- | ---: | --- |
| 1. Build | 16 | Five made people, props, effects, music and interface. Eleven wrote one chapter each. |
| 2. Blind players | 19 | 15 first-time players and 4 reviewers. 422 findings, 3 blockers. |
| 3. Shared repairs | 22 | 9 owners repaired, 5 attackers broke the result, 8 owners repaired again. |
| 4. Chapter pass | 41 | Every chapter got an owner, then a newcomer, then the owner once more. |
| 5. Merging | 18 | Shared files, an art director, six players on long stretches. |
| 6. Six strangers | 7 | With one engineer. First marks out of ten: 8.5, 8.5, 9, 7, 8.5, 8. |
| 7. Repairs | 18 | Nine owners, two passes. |
| 8. Final proof | 8 | Marks: 8, 8, 8, 8, 8.5, 8.5. Asked whether it was fit to hand over, both engineers answered "No, not as it stands". |
| 9. Finishing | 14 | Seven owners, two passes. |
| 10. Last proof | 8 | Marks: 8.5, 8.5, 8.5, 9, 9, 9. No blockers for the first time since the newcomers of round 4. |
| 11. Last repairs | 6 | Six branches, 65 commits, merged by hand. |
| 12. Merge proof | 7 | Marks: 8, 8, 9, 9. One blocker, repaired the same night and not played again by anybody new. |

![Serious faults found per tester, round by round](../media/faults.svg)

*Blockers and major faults divided by the number of testers. The testers and their tasks differed from round to round.*

## What the players found

**The sea turned into a sea urchin.** While a player solved the last puzzle of the frozen chapter, the water broke into
spikes, and then the spikes froze. The player climbed them and lit the lamp anyway. A spike's own height had been
counted as depth that carries the flow. Since then a test swings the Moon hard for two minutes in every chapter.

**The drowned shepherd.** Right after the chapter about a drowning, a player saw a shepherd under water up to the hat,
with the sheep safe on high ground. It was a scarecrow. Scarecrows no longer stand where the ground floods.

**Three dots.** A sign over people's heads told a player nothing. The agent who looked it up found that it was drawn
whenever the program had no idea what to say. The game had been showing its own cluelessness.

**A joke in the wrong place.** The chapter in which the Moon confesses ended with the usual tally: "She got wet twice."
A player wrote that it read like a joke in the wrong place. That card has no tally now.

**Two women on a bench.** In the last picture of chapter 12 the two sat exactly behind each other and became one
person with the wrong hat. Two players found it separately.

**The impatient one.** One player was told to click fast, click wrong and skip the words. Its report says: "I am impatient and
skip words, and I still read every line after chapter 2."

## What the model did badly

**It could not hear.** The composer wrote about 1,400 lines of music code and judged the balance from measurements. Later
an agent checked the running game and found sounds missing in all thirteen chapters: boats, oars, the whale's breath,
footsteps on ice. The code existed. The game never loaded it.

**It fixed the measure and not the thing.** Players complained that the camera moved too much. An agent made it lie still, then
noticed how it had won: the camera had simply moved further away, and Ebba had shrunk from 31 pixels to 19. It added
her height to the test, "so that a camera cannot win by standing far off". Later, people seen from far away were
drawn up to 1.7 times larger to make up for it. On a phone they are still small.

**The help was the worst helper.** The button for stuck players was behind three of the ten blockers and came up in more
than a quarter of the serious complaints. It pointed to the far side of the world, sent players in circles, and once led a player to drown a lamp and then blamed them for it. Only in round 7 did it
begin to try each move on a second, invisible sea before giving advice.

**Repairs broke things.** After the first repairs the Moon, who is the narrator, had become an empty glass ring. A reviewer
wrote that a new player "sees a soap bubble".

**It forgot the clock.** In round 11 one agent ran for more than seven hours while finished work waited for it. The
coordinator had set no time limit and only stepped in when the person asked. In the next round every agent had 45 minutes, and all seven
finished.

**The agents got in each other's way.** They shared a folder and overwrote each other's screenshots, in at least three rounds.
Some used a command they had been told not to use. The "blind" players could see the titles of the project's tasks, and
some of them pointed that out themselves. From round 4 on, players who started in a later chapter were told the controls and
the rule of the tides first.

**The last marks did not go up.** 8, 8, 9 and 9 in round 12, against 8.5 to 9 in round 10. Those were different players
in different chapters, but it is no proof of progress either.

## What this run shows

The model kept one idea, one tone and one codebase together over 56 hours and 184 agents. It could invent a game,
build an ocean and a renderer for it, and organise its own critics. The critics mattered most: all ten blockers
were found by agents that had not made the part they broke.

It was weakest where it had no senses. It never heard the music and never felt the game move under a finger. It also
judged itself, and that is why the marks on this page should not count for much. The real test is a person who plays it.

## The numbers

| The run | |
| --- | --- |
| Responses, all from Claude Opus 5.6 | 24,431 (565 by the coordinator, 23,866 by agents) |
| Tool calls | 44,286 |
| Tokens written | 23.2 million |
| Tokens read from cache | 5.4 billion |
| Estimated cost at list prices | about $2,200 |
| Findings in eight test rounds | 1,215, overlaps not removed |
| Blockers among them | 10 |
| Source at the finish | 15,730 lines, 124 commits |

This page, the README, the trailer and the site came afterwards, from a second request. The trailer was filmed inside the
game, frame by frame, with the game's own music ([`tools/film`](../tools/film)).
