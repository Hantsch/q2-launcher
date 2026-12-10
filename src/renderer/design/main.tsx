import './bridge-stub'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '@fontsource-variable/inter'
import '@fontsource-variable/oswald'
import '@fontsource-variable/jetbrains-mono'

import './design.css'
import { initI18n } from '@renderer/i18n'
import { DesignReference } from './DesignReference'

async function start(): Promise<void> {
  const container = document.getElementById('root')
  if (!container) throw new Error('#root is missing from design.html')

  // The reference shows the shipped language; it never asks main for the user's setting.
  await initI18n('en')

  createRoot(container).render(
    <StrictMode>
      <DesignReference />
    </StrictMode>,
  )
}

void start()
