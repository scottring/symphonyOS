// Stylesheets that live beside a component. They are all loaded up front, in
// this order and ahead of styles/app, even when the component itself is fetched
// later: a sheet that arrived with its component would land after the app's and
// could win where it loses today.
import '@/components/plan/fold/paperFold.css'
import '@/lib/fold/levelStep.css'
import '@/components/plan/fold/sheet.css'
import '@/components/canvas/strip/horizonStrip.css'
import '@/components/plan/constellation/alongside.css'
import './today-picture.css'
import '@/components/guide/guide.css'
import '@/components/guide/coach.css'
import '@/components/canvas/week/weekList.css'
import '@/shell/connected-workspace.css'
import '@/components/explain/guide.css'
import './onboarding.css'
