import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import '@fontsource/ibm-plex-sans-arabic/400.css'
import '@fontsource/ibm-plex-sans-arabic/500.css'
import '@fontsource/ibm-plex-sans-arabic/600.css'
import './styles.css'
import './i18n'
import { DirectionProvider, MantineProvider } from '@mantine/core'
import { Notifications } from '@mantine/notifications'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { App } from './App'
import { theme } from './theme'

const root = document.getElementById('root')
if (!root) throw new Error('#root element missing from index.html')

createRoot(root).render(
  <StrictMode>
    <DirectionProvider detectDirection={false} initialDirection="ltr">
      <MantineProvider theme={theme} defaultColorScheme="light">
        <Notifications position="bottom-right" autoClose={3500} />
        <HashRouter>
          <App />
        </HashRouter>
      </MantineProvider>
    </DirectionProvider>
  </StrictMode>,
)
