-- Parcours de commande (schéma repris du prototype de référence) : catalogue, demandes, commandes.
-- Idempotent : rejoué par npm run ia:ingest, qui remplit aussi le catalogue depuis ia/data/.
CREATE EXTENSION IF NOT EXISTS vector;

-- Catalogue vectorisé utilisé par le service IA (une ligne par fiche, arômes et fragrances)
CREATE TABLE IF NOT EXISTS catalog_items (
  id SERIAL PRIMARY KEY,
  ref_code VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(50) NOT NULL,
  application_type VARCHAR(100) NOT NULL,
  sensory_notes TEXT NOT NULL,
  is_natural BOOLEAN DEFAULT true,
  embedding vector(768),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sample_requests (
  id SERIAL PRIMARY KEY,
  reference_id INT NOT NULL,
  client_name VARCHAR(100),
  shipping_address TEXT NOT NULL,
  quantity INT DEFAULT 1,
  status VARCHAR(50) DEFAULT 'Demandé',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Arômes proposés par l'assistant (fiches de ia/data/ ; données synthétiques sourcées)
CREATE TABLE IF NOT EXISTS flavors (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  family TEXT NOT NULL,
  notes TEXT[] NOT NULL DEFAULT '{}',
  is_natural BOOLEAN NOT NULL,
  formats TEXT[] NOT NULL,
  applications TEXT[] NOT NULL DEFAULT '{}',
  strengths TEXT[] NOT NULL DEFAULT '{}',
  packagings TEXT[] NOT NULL DEFAULT '{}',
  description TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Catalogue synthétique de démonstration'
);

-- Le client de la démo (persona Julien)
CREATE TABLE IF NOT EXISTS clients (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT NOT NULL,
  email TEXT NOT NULL,
  address TEXT NOT NULL
);

INSERT INTO clients (name, company, email, address)
SELECT 'Julien', 'PME Boissons', 'julien@pme-boissons.example', '12 rue des Vergers, 69000 Lyon'
WHERE NOT EXISTS (SELECT 1 FROM clients);

-- Demandes : échantillon (référence du catalogue) ou relais vers un expert
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients (id),
  kind TEXT NOT NULL CHECK (kind IN ('sample', 'expert')),
  need TEXT NOT NULL,
  criteria JSONB NOT NULL DEFAULT '{}',
  flavor_id INTEGER REFERENCES flavors (id),
  address TEXT,
  status TEXT NOT NULL,
  feedback TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients (id),
  request_id INTEGER REFERENCES requests (id),
  flavor_id INTEGER NOT NULL REFERENCES flavors (id),
  quantity_kg NUMERIC(10, 2) NOT NULL CHECK (quantity_kg > 0),
  packaging TEXT NOT NULL,
  address TEXT NOT NULL,
  internal_ref TEXT,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Historique des statuts, pour dater chaque étape de la frise de suivi
CREATE TABLE IF NOT EXISTS status_events (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject TEXT NOT NULL CHECK (subject IN ('request', 'order')),
  subject_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
