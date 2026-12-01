import { contextBridge, ipcRenderer } from 'electron'
import { CHANNEL_NAMES, type OpticsBridge } from '../shared/channels'

// The screens get exactly one function, limited to the known channels.
// No Node.js, no file system, no raw IPC.
const allowed = new Set<string>(CHANNEL_NAMES)

const bridge: OpticsBridge = {
  invoke(channel, input) {
    if (!allowed.has(channel)) {
      return Promise.reject(new Error(`Unknown channel: ${String(channel)}`))
    }
    return ipcRenderer.invoke(channel, input)
  },
}

contextBridge.exposeInMainWorld('optics', bridge)
