// Manifest "appli" pour un client : quand il ajoute sa page de RDV sur l'écran d'accueil de son iPhone,
// l'icône rouvre directement SA page de RDV (où il peut activer les rappels).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[0-9a-f-]{36}$/.test(token);
  return Response.json(
    {
      name: 'Ediz Barber',
      short_name: 'Ediz Barber',
      start_url: valid ? `/rdv/${token}` : '/',
      scope: '/',
      display: 'standalone',
      background_color: '#0E0F11',
      theme_color: '#0E0F11',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
}
