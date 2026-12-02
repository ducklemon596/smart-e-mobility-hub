# Smart E-Mobility Hub

Static demo for the Software Engineering (CO3001) assignment, Group 4, HCMUT. It uses HTML, CSS and JavaScript with demo data in the browser.

Live demo: https://ducklemon596.github.io/smart-e-mobility-hub/

| Portal | Page | Screens |
|---|---|---|
| Student | `index.html` | Search, reservations, pick-up and return, parking bookings, charging requests and session details |
| Operator | `operator.html` | Network dashboard, charging schedule, parking bookings, incidents, redistribution, What-if and Simulation Data Tool |

Open either HTML file or serve the folder with:

```bash
python3 -m http.server 5178
```

Use the role link in the header to switch portals in the **same tab** and keep the demo state. Use **Simulation Data Tool → Reset** to reload the fixture. Role switching represents a demo session; both portals run entirely in the browser.

- **Parking:** reserve a slot, then use **Demo clock** to reach its booking window. To try relocation, report a blockage and allow relocation as Student, then switch to Operator and open **Parking Bookings**.
- **Charging:** submit a request, then find its allocation in **Charging Schedule** as Operator. Advance to the scheduled start and use **Record connection** to simulate arrival and connection. Advance to the end to see the outcome. Charging completion keeps the slot occupied until a verified departure.
- **Redistribution:** confirm departure on an unstarted order, then confirm arrival on its protected slot. The dashboard reflects the vehicle and capacity changes.
- **What-if:** save a scenario, run it, and evaluate an available recommendation. The demo uses a fixed seed and a simplified workload documented on the setup screen.
- **Screen states:** use the drawer to preview the wireframe messages and trigger supported example states.
