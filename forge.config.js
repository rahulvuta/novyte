export default {
  packagerConfig: { name: 'Novyte', appBundleId: 'app.novyte.desktop', asar: true },
  makers: [{ name: '@electron-forge/maker-zip', platforms: ['darwin'] }],
  plugins: [
    {
      name: '@electron-forge/plugin-vite',
      config: {
        build: [
          { entry: 'src/main/main.ts', config: 'vite.main.config.ts', target: 'main' },
          { entry: 'src/main/preload.ts', config: 'vite.main.config.ts', target: 'preload' },
        ],
        renderer: [{ name: 'main_window', config: 'vite.renderer.config.ts' }],
      },
    },
  ],
}
