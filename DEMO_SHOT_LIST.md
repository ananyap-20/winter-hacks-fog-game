# Demo video shot list

Rules: under 3 minutes, on YouTube (public or unlisted). **Features not shown in the video don't count, and the video must show AWS.**
Target 2:40, so there is slack. Record in pieces and cut them together. No voice acting is needed: use on-screen text or a short voiceover if you like.

Before recording:
- Play it from the live Amplify site, not localhost. It proves the AWS part and is what judges will open.
- Headphones on, for the sound. Record the screen at 1080p, browser full screen, mouse hidden.
- Open the forecast on the live site first and check it says "Forecast tonight", not "A typical December night". If it says typical night, the API isn't reachable from the site yet. Don't record until that's fixed.
- To save time while recording, use a fresh drive and have the keys ready: W, S, L, F, H, C, A, D.

| Time | What's on screen | What it shows |
|---|---|---|
| 0:00 to 0:12 | Black. Fade in the first line: "Every winter, dense fog settles over the highways of north India…" (the about screen) | The problem, with the real 14,583 figure |
| 0:12 to 0:40 | The planner on the live site. Pick Delhi to Karnal, type a guess of your stopping distance, press "check the road". Show the trip card and the best time to leave | The planner, and the forecast turned into a stopping-distance check |
| 0:40 to 0:55 | **AWS moment 1.** Open devtools Network tab (or the browser address bar) as you press "check the road": show the request going to `execute-api.ap-south-1.amazonaws.com`. Say or caption: "This forecast comes from our backend on AWS" | Real use of AWS, on screen |
| 0:55 to 1:05 | Click "go to the simulation". Title, "start driving", the briefing with the **forecast line** ("Forecast tonight: visibility … near Panipat") | The planner leading into the sim |
| 1:05 to 1:30 | Drive: too fast in the fog on high beam, crash, replay from behind, then "Back to just before that. Try it again." Slow down, low beam, fog lamps, demister | The core idea: you feel how little you can see, and the rewind |
| 1:30 to 1:50 | The braking truck: brake in time (or crash), then the ghost replay at 60, 80 and 100 km/h | Stopping distance made visible |
| 1:50 to 2:15 | Quick cuts, 3 to 4 seconds each: the pile-up, buffaloes in your lights, the unlit tractor you follow, the eyelids closing and the dhaba, the wrong-way motorbike | The range of real winter hazards |
| 2:15 to 2:30 | The ending: the fog thins, the lamp posts flicker, the village lights ahead. The words: "Slow down. Low beam. Keep your distance. Be patient." | The warm ending |
| 2:30 to 2:50 | **AWS moment 2.** Cut to the AWS console in `ap-south-1`: the six Lambda functions, the three DynamoDB tables, the API Gateway API. If you can, show the counter table with a run in it. Caption: "API Gateway, Lambda and DynamoDB in Mumbai, hosted on Amplify" | The AWS part, for the judges' checklist |
| 2:50 to 2:58 | Title card: "Play it: [Amplify URL]" and the GitHub link | Where to find it |

Tips:
- **If you run short on time**, cut the quick-hazard montage to 2 or 3 clips, not the AWS moments or the planner. Those matter most.
- **The rewind and the replay are the strongest moments.** Don't cut them.
- Don't show any key or token: keep the AWS console on the resources list, never on a settings or credentials page. Don't show `.env.local`.
- Don't claim the game reduces accidents. Say "teaches", "shows" or "lets you feel", not "prevents".
- Use the actual words on screen. Don't invent a name for the game: it has none.

Features to make sure appear (so they count): the planner, the forecast line, the guess vs the calculated distance, the crash and rewind, the replay, the ghost replay, the dhaba/tiredness, the village ending, and AWS.
