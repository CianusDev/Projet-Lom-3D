import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode galerie` fait de même avec la page qui montre les personnages.
// `--mode page-unique` met tout le jeu dans un seul fichier HTML, facile à partager.
export default defineConfig(({ mode }) => {
  const galerie = mode === 'galerie';
  const unique = mode === 'page-unique' || galerie;
  return {
    base: './',
    plugins: unique ? [viteSingleFile()] : [],
    build: { outDir: galerie ? 'dist-galerie' : unique ? 'dist-page-unique' : 'dist', rolldownOptions: galerie ? { input: 'galerie.html' } : {}, chunkSizeWarningLimit: 900 },
  };
});
