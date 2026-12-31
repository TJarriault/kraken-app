import { useEffect, useState, type FormEvent } from 'react';
import { secretLabels, secretNames, type SecretName, type SecretStatus } from '@kraken/shared';
import './App.css';

interface AuthResponse {
  authenticated: boolean;
  executionMode: 'paper';
}

interface SecretStatusResponse {
  secrets: SecretStatus[];
}

interface NewsFeed {
  id: string;
  url: string;
}

interface NewsFeedResponse {
  feeds: NewsFeed[];
}

interface GeminiConnectionResponse {
  status?: string;
  model?: string;
  error?: string;
}

const geminiConnectionErrorMessages: Record<string, string> = {
  missing_api_key: 'Enregistrez d’abord une clé Gemini.',
  authentication: 'Gemini a refusé la clé API enregistrée.',
  model_not_found: 'Ce modèle Gemini est introuvable.',
  unsupported_model: 'Ce modèle ne prend pas en charge la génération de contenu.',
  rate_limited: 'Limite de requêtes Gemini atteinte. Réessayez plus tard.',
  timeout: 'Le test Gemini a expiré.',
  unavailable: 'Le service Gemini est temporairement indisponible.',
  invalid_response: 'Gemini a renvoyé des métadonnées de modèle invalides.',
  request_rejected: 'Gemini a refusé la requête de vérification.',
};

function App() {
  const [authenticated, setAuthenticated] = useState<boolean | undefined>();
  const [password, setPassword] = useState('');
  const [secretName, setSecretName] = useState<SecretName>('GEMINI_API_KEY');
  const [secretValue, setSecretValue] = useState('');
  const [secretStatuses, setSecretStatuses] = useState<SecretStatus[]>([]);
  const [newsFeeds, setNewsFeeds] = useState<NewsFeed[]>([]);
  const [newFeedId, setNewFeedId] = useState('');
  const [newFeedUrl, setNewFeedUrl] = useState('');
  const [geminiModel, setGeminiModel] = useState('');
  const [testingGemini, setTestingGemini] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const geminiKeyConfigured = secretStatuses.some(
    (status) => status.name === 'GEMINI_API_KEY' && status.configured,
  );

  async function loadSecretStatuses(): Promise<void> {
    const response = await fetch('/api/secrets');
    if (!response.ok) {
      throw new Error('Impossible de lire l’état de configuration des clés.');
    }
    const result = (await response.json()) as SecretStatusResponse;
    setSecretStatuses(result.secrets);
  }

  async function loadNewsFeeds(): Promise<void> {
    const response = await fetch('/api/news/feeds');
    if (!response.ok) {
      throw new Error('Impossible de lire les flux RSS configurés.');
    }
    const result = (await response.json()) as NewsFeedResponse;
    setNewsFeeds(result.feeds);
  }

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/me')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('API indisponible.');
        }
        return (await response.json()) as AuthResponse;
      })
      .then(async (result) => {
        if (!active) return;
        setAuthenticated(result.authenticated);
        if (result.authenticated) {
          await Promise.all([loadSecretStatuses(), loadNewsFeeds()]);
        }
      })
      .catch(() => {
        if (active) setError('Impossible de joindre l’API. Vérifiez que les conteneurs sont démarrés.');
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError('');
    setNotice('');

    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    setPassword('');
    if (!response.ok) {
      setError(response.status === 401 ? 'Mot de passe incorrect.' : 'Connexion refusée.');
      return;
    }

    setAuthenticated(true);
    try {
      await Promise.all([loadSecretStatuses(), loadNewsFeeds()]);
    } catch {
      setError('Connexion établie, mais impossible de charger les paramètres.');
    }
  }

  async function handleSaveSecret(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError('');
    setNotice('');

    const response = await fetch('/api/secrets', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: secretName, value: secretValue }),
    });
    setSecretValue('');
    if (!response.ok) {
      setError('La clé n’a pas été enregistrée.');
      return;
    }

    await loadSecretStatuses();
    setNotice(`${secretLabels[secretName]} enregistrée et chiffrée.`);
  }

  async function handleGeminiTest(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError('');
    setNotice('');
    setTestingGemini(true);

    try {
      const response = await fetch('/api/gemini/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: geminiModel }),
      });
      const result = (await response.json()) as GeminiConnectionResponse;
      if (!response.ok) {
        setError(
          geminiConnectionErrorMessages[result.error ?? ''] ??
            'Le test de connexion Gemini a échoué.',
        );
        return;
      }
      if (result.status !== 'connected' || result.model !== geminiModel) {
        setError('La réponse du test de connexion Gemini est invalide.');
        return;
      }
      setNotice(`Connexion Gemini réussie pour ${result.model}. Aucun contenu n’a été généré.`);
    } catch {
      setError('Impossible de joindre l’API pour tester Gemini.');
    } finally {
      setTestingGemini(false);
    }
  }

  function handleAddNewsFeed(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError('');
    setNotice('');
    if (newsFeeds.some((feed) => feed.id === newFeedId)) {
      setError('Cet identifiant de source est déjà utilisé.');
      return;
    }
    setNewsFeeds((feeds) => [...feeds, { id: newFeedId, url: newFeedUrl }]);
    setNewFeedId('');
    setNewFeedUrl('');
  }

  async function handleSaveNewsFeeds(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError('');
    setNotice('');

    try {
      const response = await fetch('/api/news/feeds', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feeds: newsFeeds }),
      });
      if (!response.ok) {
        setError('Les flux RSS sont invalides ou n’ont pas pu être enregistrés.');
        return;
      }
      setNotice('Configuration des flux RSS enregistrée.');
    } catch {
      setError('Impossible de joindre l’API pour enregistrer les flux RSS.');
    }
  }

  async function handleLogout(): Promise<void> {
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (response.ok) {
      setAuthenticated(false);
      setSecretStatuses([]);
      setNewsFeeds([]);
      setNotice('');
    } else {
      setError('La déconnexion a échoué.');
    }
  }

  return (
    <main className="page">
      <header className="header">
        <div>
          <p className="eyebrow">KRAKEN · PILOTAGE LOCAL</p>
          <h1>Assistant crypto</h1>
        </div>
        <span className="mode-badge">Paper Trading par défaut</span>
      </header>

      <section className="panel" aria-labelledby="security-title">
        <h2 id="security-title">Configuration sécurisée</h2>
        <p className="description">
          Les clés sont chiffrées avant leur stockage. Elles ne sont jamais relues ni affichées.
        </p>

        {authenticated === undefined && <p role="status">Vérification de la session…</p>}

        {authenticated === false && (
          <form className="form" onSubmit={(event) => void handleLogin(event)}>
            <label htmlFor="password">Mot de passe local</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button type="submit">Se connecter</button>
          </form>
        )}

        {authenticated === true && (
          <>
            <div className="secret-list" aria-label="État des clés">
              {secretNames.map((name) => {
                const status = secretStatuses.find((entry) => entry.name === name);
                return (
                  <div className="secret-row" key={name}>
                    <span>{secretLabels[name]}</span>
                    <span className={status?.configured ? 'configured' : 'missing'}>
                      {status?.configured ? 'Configurée' : 'Non configurée'}
                    </span>
                  </div>
                );
              })}
            </div>
            <form className="form" onSubmit={(event) => void handleSaveSecret(event)}>
              <label htmlFor="secret-name">Clé à enregistrer</label>
              <select
                id="secret-name"
                value={secretName}
                onChange={(event) => setSecretName(event.target.value as SecretName)}
              >
                {secretNames.map((name) => (
                  <option key={name} value={name}>
                    {secretLabels[name]}
                  </option>
                ))}
              </select>
              <label htmlFor="secret-value">Nouvelle valeur</label>
              <input
                id="secret-value"
                type="password"
                autoComplete="new-password"
                value={secretValue}
                onChange={(event) => setSecretValue(event.target.value)}
                required
              />
              <div className="actions">
                <button type="submit">Enregistrer la clé</button>
                <button className="secondary" type="button" onClick={() => void handleLogout()}>
                  Se déconnecter
                </button>
              </div>
            </form>
            <form className="form" onSubmit={(event) => void handleGeminiTest(event)}>
              <label htmlFor="gemini-model">Modèle Gemini à tester</label>
              <input
                id="gemini-model"
                type="text"
                autoComplete="off"
                maxLength={128}
                pattern="[A-Za-z0-9._-]{1,128}"
                value={geminiModel}
                onChange={(event) => setGeminiModel(event.target.value)}
                required
              />
              {!geminiKeyConfigured && (
                <p className="description">Enregistrez d’abord une clé Gemini pour activer le test.</p>
              )}
              <button type="submit" disabled={!geminiKeyConfigured || testingGemini}>
                {testingGemini ? 'Test en cours…' : 'Tester la connexion Gemini'}
              </button>
            </form>
            <section aria-labelledby="news-feeds-title">
              <h3 id="news-feeds-title">Sources d’actualités</h3>
              <p className="description">
                Configurez jusqu’à 10 flux RSS publics en HTTPS. Aucun flux n’est préconfiguré.
              </p>
              <form className="form" onSubmit={handleAddNewsFeed}>
                <label htmlFor="news-feed-id">Identifiant de source</label>
                <input
                  id="news-feed-id"
                  type="text"
                  autoComplete="off"
                  maxLength={64}
                  pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,63}"
                  value={newFeedId}
                  onChange={(event) => setNewFeedId(event.target.value)}
                  required
                />
                <label htmlFor="news-feed-url">URL du flux RSS</label>
                <input
                  id="news-feed-url"
                  type="url"
                  autoComplete="url"
                  maxLength={2048}
                  value={newFeedUrl}
                  onChange={(event) => setNewFeedUrl(event.target.value)}
                  required
                />
                <button type="submit" disabled={newsFeeds.length >= 10}>
                  Ajouter la source
                </button>
              </form>
              <form className="form" onSubmit={(event) => void handleSaveNewsFeeds(event)}>
                {newsFeeds.length === 0 ? (
                  <p className="description">Aucune source configurée.</p>
                ) : (
                  newsFeeds.map((feed, index) => (
                    <div className="form" key={`${index}-${feed.id}`}>
                      <label htmlFor={`feed-id-${index}`}>Identifiant de source</label>
                      <input
                        id={`feed-id-${index}`}
                        type="text"
                        maxLength={64}
                        pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,63}"
                        value={feed.id}
                        onChange={(event) =>
                          setNewsFeeds((feeds) =>
                            feeds.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, id: event.target.value } : entry,
                            ),
                          )
                        }
                        required
                      />
                      <label htmlFor={`feed-url-${index}`}>URL du flux RSS</label>
                      <input
                        id={`feed-url-${index}`}
                        type="url"
                        maxLength={2048}
                        value={feed.url}
                        onChange={(event) =>
                          setNewsFeeds((feeds) =>
                            feeds.map((entry, entryIndex) =>
                              entryIndex === index ? { ...entry, url: event.target.value } : entry,
                            ),
                          )
                        }
                        required
                      />
                      <button
                        className="secondary"
                        type="button"
                        aria-label={`Supprimer la source ${feed.id}`}
                        onClick={() => setNewsFeeds((feeds) => feeds.filter((_, entryIndex) => entryIndex !== index))}
                      >
                        Supprimer cette source
                      </button>
                    </div>
                  ))
                )}
                <button type="submit">Enregistrer les sources RSS</button>
              </form>
            </section>
          </>
        )}

        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <p className="disclaimer">
        V1 en mode simulation. Aucun ordre réel n’est envoyé par cet écran.
      </p>
    </main>
  );
}

export default App;
