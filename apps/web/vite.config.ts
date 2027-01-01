import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

/**
 * Liste des fichiers de l'application, lue par le service worker a son
 * installation pour les mettre TOUS en cache (voir public/sw.js).
 *
 * Sans elle, seuls les ecrans deja ouverts etaient disponibles hors ligne : les
 * pages sont chargees a la demande, et ouvrir sans reseau un ecran jamais
 * visite echouait. Seuls les scripts et feuilles de style sont listes — les
 * gros fichiers optionnels (xlsx, charts) en font partie, ce qui est voulu :
 * l'import Excel ne marche pas hors ligne, mais son absence ne doit pas casser
 * le chargement d'un ecran qui l'importe.
 */
function precacheManifest(): Plugin {
  return {
    name: 'oculo-precache-manifest',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => /\.(js|css)$/.test(f))
        .map((f) => `/${f}`)
        .sort();
      this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) });
    },
  };
}

/**
 * Page publique « test de vue » (lien des pubs) : Facebook et WhatsApp lisent
 * le HTML sans exécuter le JavaScript. Sans page dédiée, l'aperçu du lien
 * affichait le titre et l'image d'OculoSaaS. On écrit donc une copie
 * d'index.html avec ses propres balises, servie par Netlify sur
 * /test-de-vue/* (voir netlify.toml).
 */
function testDeVuePage(): Plugin {
  let apiUrl = 'https://api.oculosaas.com';
  return {
    name: 'oculo-test-de-vue-page',
    apply: 'build',
    configResolved(config) {
      if (config.env.VITE_API_URL) apiUrl = String(config.env.VITE_API_URL).replace(/\/$/, '');
    },
    closeBundle() {
      const dist = fileURLToPath(new URL('./dist/', import.meta.url));
      const src = readFileSync(`${dist}index.html`, 'utf8');
      const title = 'Réserve ton test de vue gratuit';
      const desc = 'Choisis ton jour et ton heure, on te confirme par téléphone. Test de vue gratuit chez ton opticien à Daloa.';
      const img = 'https://oculosaas.com/og-test-de-vue.jpg';
      const out = src
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
        .replace(/<meta\s+name="description"[\s\S]*?\/>/, `<meta name="description" content="${desc}" />`)
        .replace(/<meta name="robots"[^>]*\/>/, '<meta name="robots" content="noindex, follow" />')
        .replace(/<meta\s+name="keywords"[\s\S]*?\/>/, '')
        .replace(/<meta name="author"[^>]*\/>/, '<meta name="author" content="LUNEO" />')
        .replace(/<meta name="apple-mobile-web-app-title"[^>]*\/>/, '<meta name="apple-mobile-web-app-title" content="LUNEO" />')
        .replace(/<link rel="canonical"[^>]*\/>/, '')
        .replace(/<meta property="og:site_name"[^>]*\/>/, '<meta property="og:site_name" content="LUNEO" />')
        .replace(/<meta property="og:title"[^>]*\/>/, `<meta property="og:title" content="${title}" />`)
        .replace(/<meta\s+property="og:description"[\s\S]*?\/>/, `<meta property="og:description" content="${desc}" />`)
        .replace(/<meta property="og:url"[^>]*\/>/, '')
        .replace(/<meta property="og:image" [^>]*\/>/, `<meta property="og:image" content="${img}" />`)
        .replace(/<meta\s+property="og:image:alt"[\s\S]*?\/>/, `<meta property="og:image:alt" content="${title}" />`)
        .replace(/<meta name="twitter:title"[^>]*\/>/, `<meta name="twitter:title" content="${title}" />`)
        .replace(/<meta\s+name="twitter:description"[\s\S]*?\/>/, `<meta name="twitter:description" content="${desc}" />`)
        .replace(/<meta name="twitter:image"[^>]*\/>/, `<meta name="twitter:image" content="${img}" />`)
        .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
        // Vitesse sur téléphone (pub) : pas de « Se connecter avec Google » ici
        // (106 Ko qui ralentissaient l'affichage du formulaire).
        .replace(/\s*<!--[^>]*Google Identity[^>]*-->\s*<script src="https:\/\/accounts\.google\.com\/gsi\/client"[^>]*><\/script>/, '')
        .replace('</head>', `${speedUp(dist, apiUrl)}\n  </head>`);
      if (out.includes('accounts.google.com/gsi') || !out.includes('__tdvStore')) throw new Error('test-de-vue.html : accélération non appliquée');
      if (!out.includes(`content="${title}"`) || out.includes('og-image-v2.jpg') || /logiciel|content="OculoSaaS/i.test(out)) throw new Error('test-de-vue.html : balises non remplacées');
      writeFileSync(`${dist}test-de-vue.html`, out);
    },
  };
}

/**
 * Page test de vue : le formulaire s'affichait au bout de ~6 s en 4G lente,
 * à cause d'une cascade (appli → page → traductions → infos du magasin).
 * On lance tout en même temps dès le HTML : page et traductions françaises
 * préchargées, infos du magasin demandées tout de suite (reprises par
 * getPublicLeadForm).
 */
function speedUp(dist: string, apiUrl: string): string {
  const assets = readdirSync(`${dist}assets`);
  const pick = (re: RegExp) => {
    const f = assets.find((a) => re.test(a));
    if (!f) throw new Error(`test-de-vue.html : fichier introuvable ${re}`);
    return f;
  };
  const page = pick(/^TestDeVuePage-[\w-]+\.js$/);
  const fr = pick(/^fr-[\w-]+\.js$/);
  const api = JSON.stringify(apiUrl);
  return [
    `    <link rel="preconnect" href=${api} crossorigin />`,
    `    <link rel="modulepreload" crossorigin href="/assets/${page}" />`,
    `    <link rel="modulepreload" crossorigin href="/assets/${fr}" />`,
    `    <script>(function(){var m=location.pathname.match(/^\\/test-de-vue\\/([^\\/?#]+)/);if(!m||!window.fetch)return;` +
      `window.__tdvStore={key:decodeURIComponent(m[1]),p:fetch(${api}+'/public/leads/'+m[1]).then(function(r){if(!r.ok)throw new Error(String(r.status));return r.json();})};` +
      `window.__tdvStore.p.catch(function(){});})();</script>`,
  ].join('\n');
}

export default defineConfig({
  plugins: [react(), precacheManifest(), testDeVuePage()],
  // Identifiant de build (horodatage) injecté dans le client. Sert à forcer la
  // détection d'une nouvelle version du service worker à chaque déploiement
  // (l'URL /sw.js?v=<build> change → le navigateur réinstalle le SW → MAJ auto).
  define: {
    __SW_VERSION__: JSON.stringify(String(Date.now())),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        // Sépare les grosses dépendances en chunks dédiés (meilleur cache,
        // bundle initial plus léger). chart.js ne se charge que sur le dashboard.
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          charts: ['chart.js', 'react-chartjs-2'],
          query: ['@tanstack/react-query', '@tanstack/react-table'],
          forms: ['react-hook-form', '@hookform/resolvers', 'zod'],
          i18n: ['i18next', 'react-i18next'],
        },
      },
    },
  },
});
