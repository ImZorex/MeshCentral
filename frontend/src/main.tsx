import { render } from 'preact'
import './tokens.css'
import { App } from './App'

// restore persisted preferences before first paint (dark is the default)
const root = document.documentElement
root.dataset.theme = localStorage.getItem('mc.theme') ?? 'dark'
root.dataset.density = localStorage.getItem('mc.density') ?? 'comfortable'

render(<App />, document.getElementById('app')!)
