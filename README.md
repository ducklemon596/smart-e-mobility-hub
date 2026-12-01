# Smart E-Mobility Hub

Static front-end demo for the Software Engineering (CO3001) assignment, Group 4, HCMUT.
It shows the screens specified in the report's wireframes (WF-A00 to WF-D03) with an in-browser fixture, so no backend is needed.

## Pages

| Page | File | Screens |
|---|---|---|
| Student | `index.html` | Search & Reserve, My Reservation, Active Trip / Return, Parking, Charging |
| Operator | `operator.html` | Network Dashboard, Charging Schedule, Incidents, Redistribution, What-if Simulation, Simulation Data Tool |

Each screen has a **Screen states** panel (bottom right) that shows or triggers the alternative (A), exception (E) and business-rule (BR) flows from the specification.

## Run

Open `index.html` or `operator.html` directly in a browser, or serve the folder:

```bash
python -m http.server 5178
```

Then visit `http://localhost:5178/` (Student) or `http://localhost:5178/operator.html` (Operator).

All data are illustrative and kept in memory. Reloading the page resets the demo.
