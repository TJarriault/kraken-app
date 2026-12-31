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

function App() {
  const [authenticated, setAuthenticated] = useState<boolean | undefined>();
  const [password, setPassword] = useState('');
  const [secretName, setSecretName] = useState<SecretName>('GEMINI_API_KEY');
  const [secretValue, setSecretValue] = useState('');
  const [secretStatuses, setSecretStatuses] = useState<SecretStatus[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function loadSecretStatuses(): Promise<void> {
    const response = await fetch('/api/secrets');
    if (!response.ok) {
      throw new Error('Impossible de lire l’état de configuration des clés.');
    }
    const result = (await response.json()) as SecretStatusResponse;
    setSecretStatuses(result.secrets);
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
          await loadSecretStatuses();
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
    await loadSecretStatuses();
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

  async function handleLogout(): Promise<void> {
    const response = await fetch('/api/auth/logout', { method: 'POST' });
    if (response.ok) {
      setAuthenticated(false);
      setSecretStatuses([]);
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
