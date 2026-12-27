import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('novyte', (name: string, ...args: unknown[]) => ipcRenderer.invoke('novyte', name, args))
