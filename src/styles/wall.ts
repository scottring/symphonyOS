// The kitchen wall's and the kids' tablets' stylesheets, in the order their
// rules apply, after styles/app. Only those screens fetch them: main.tsx asks
// for them before first paint, and the two routes ask again (a no-op by then)
// in case someone arrives from inside the app.
import './canvas-kiosk.css'
import './kiosk-v1.css'
// Math of the day's stage, with the wall's other styles (a component-level
// import shipped as its own file, which the kitchen wall never applied).
import './kiosk-math.css'
// The house's power (the wall's Energy stage).
import './kiosk-energy.css'
// All of today · This weekend on the wall.
import './kiosk-agenda.css'
// The kept school digest on the wall (More → School digest).
import './kiosk-digest.css'
// The kids' jobs on the wall: the board, Jax's comics, the job on Home.
import './kiosk-jobs.css'
// The house on the kitchen wall.
import './kiosk-house.css'
// Relish at the table: tonight's question and dinnertime games.
import './kiosk-relish.css'
// A kid's tablet (/kid).
import './kid-kiosk.css'
