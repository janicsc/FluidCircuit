# Usability test – ready to run (about 20 min per person)

Purpose: confirm with real users what the automated and expert checks cannot (UX.md, `npm test`):
that FluidCircuit is easy to use. Nielsen: 5 participants find about 85 % of the usability problems.

## Setup
- Participants: 3–5 colleagues who dimension vacuum or cooling lines; at least 2 who have not seen the tool.
- Open the simulator in a fresh browser profile (the first-visit state).
- Ask them to think aloud. Do not help. Note where they hesitate, misclick or ask.

## Tasks (read out one at a time)
| # | Task | Success when | Target |
|---|---|---|---|
| 1 | "How long does the vacuum chamber take to pump down to 1 mbar and vent again?" | reads the cycle time (≈ 100 s) | < 1 min |
| 2 | "Replace the dry pump with a 20 l/s pump. How much faster is the pump-down?" | changes S, reruns cycle, names the new time | < 2 min |
| 3 | "Which of 4, 6 and 8 mm tubing on the vent line is enough to vent in under 10 s?" | uses Compare variants (or edits 3×) and answers | < 4 min |
| 4 | "Draw a 50 l chamber with a 3 m DN25 hose to a 10 l/s pump and read the pressure after 1 minute." | working circuit, reads value | < 5 min |
| 5 | "In the chiller loop: is the motor's coolant flow above 6 l/min and below 3 m/s?" | answers from the panel or steady state | < 2 min |

## After the tasks: System Usability Scale (score 1 = disagree … 5 = agree; J. Brooke, 1986)
1. I think that I would like to use this tool frequently.
2. I found the tool unnecessarily complex.
3. I thought the tool was easy to use.
4. I think that I would need support to be able to use this tool.
5. I found the various functions in this tool were well integrated.
6. I thought there was too much inconsistency in this tool.
7. I would imagine that most people would learn to use this tool very quickly.
8. I found the tool very cumbersome to use.
9. I felt very confident using the tool.
10. I needed to learn a lot of things before I could get going with this tool.

SUS = 2.5 × (Σ(odd items − 1) + Σ(5 − even items)). Above 68 is above average, above 80 is good.

## Results template (send this back for fixing)
| Participant | Task | Done? | Time | Where they got stuck / what they said |
|---|---|---|---|---|
| P1 | 1 | | | |

SUS per participant: P1 __  P2 __  P3 __  P4 __  P5 __  → mean __
