// Aplica el estilo visual guardado antes de pintar, para evitar un parpadeo de colores.
try { document.documentElement.dataset.tema = localStorage.getItem('cero.tema') || 'confianza'; } catch (e) { /* sin almacenamiento */ }
