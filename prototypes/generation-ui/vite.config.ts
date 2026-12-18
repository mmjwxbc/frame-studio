import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  plugins: [viteSingleFile()],
  base: './',
  esbuild: { jsx: 'automatic' },
  build: { target: 'es2022', reportCompressedSize: false },
})
