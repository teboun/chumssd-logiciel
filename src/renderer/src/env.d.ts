/// <reference types="vite/client" />
import type { OpticsBridge } from '../../shared/channels'

declare global {
  interface Window {
    optics: OpticsBridge
  }
}

export {}
