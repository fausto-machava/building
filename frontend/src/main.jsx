import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import './assets/styles/global.css'
import './assets/styles/request-details.css'
import './assets/styles/branding.css'
import './assets/styles/property-presentation.css'
import './assets/styles/project-showcase.css'
import './assets/styles/project-tour.css'
import './assets/styles/application-ux.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
