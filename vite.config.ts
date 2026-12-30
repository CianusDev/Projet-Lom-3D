import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode page-unique` met tout le jeu dans un seul fichier HTML, facile à partager.
export default defineConfig(({ mode }) => {
  const unique = mode === 'page-unique';
  return {
    base: './',
    plugins: unique ? [viteSingleFile()] : [],
    build: { outDir: unique ? 'dist-page-unique' : 'dist', chunkSizeWarningLimit: 900 },
  };
});
